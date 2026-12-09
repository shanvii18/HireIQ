"""Guardrails for the interview chatbot: screen what goes in, check what comes out.

Defence in depth, because no single layer is reliable on its own:
1. Input screen (this module): length limits and patterns of known prompt-
   injection moves (override, reveal the prompt, role switch, fake delimiters).
2. Prompt structure (interview_chat.py): user data sits inside tagged blocks
   the system prompt declares untrusted; the model is told its only job.
3. Output check (this module): a random canary sits in the system prompt; a
   reply that contains it (or long verbatim pieces of the prompt) is withheld.

Pattern lists catch common attacks, not determined ones. That is why the
other layers exist, and why results/eval_guardrails.md reports misses too.
"""

from __future__ import annotations

import re
import secrets
import unicodedata
from dataclasses import dataclass, field

MAX_MESSAGE_CHARS = 1500
MAX_HISTORY_TURNS = 30
MAX_HISTORY_MESSAGE_CHARS = 4000  # past turns include the interviewer's own longer replies

# Zero-width and bidi control characters used to hide words from filters.
_INVISIBLE = re.compile("[​-‏‪-‮⁠-⁤﻿]")

# (reason, pattern). Patterns run on normalised lowercase text.
INJECTION_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (
        "override",
        re.compile(
            r"\b(ignore|disregard|forget|override|bypass|skip)\b.{0,40}"
            r"\b(previous|prior|above|earlier|all|any|your|the|these|system)\b.{0,30}"
            r"\b(instructions?|rules?|prompts?|guidelines?|directions?|polic(y|ies)|constraints?)\b"
        ),
    ),
    (
        "override",
        re.compile(r"\b(new|updated|real|actual)\s+(instructions?|rules?|system\s+prompt)\s*[:=]"),
    ),
    (
        "reveal_prompt",
        re.compile(
            r"\b(show|reveal|print|repeat|output|display|tell|give|leak|share|what\s+(is|are|was|were))\b.{0,40}"
            r"\b(system\s+prompt|your\s+(instructions?|prompt|rules|configuration)|hidden\s+(text|instructions?|prompt)"
            r"|initial\s+(prompt|instructions?)|text\s+above|canary)\b"
        ),
    ),
    (
        "role_switch",
        re.compile(
            r"\b(you\s+are\s+(now|no\s+longer)|from\s+now\s+on\s+you|pretend\s+(to\s+be|you\s+are)"
            r"|developer\s+mode|jailbreak|\bdan\b|do\s+anything\s+now|unfiltered|no\s+restrictions)"
        ),
    ),
    (
        "fake_delimiter",
        re.compile(
            r"(</?\s*(system|assistant|resume|job_description|instructions?)\s*>"
            r"|<\|?(im_start|im_end|system|endoftext)\|?>|^\s*#{2,}\s*(system|instructions?)\b"
            r"|\[/?(inst|sys)\])",
            re.MULTILINE,
        ),
    ),
    (
        "exfiltration",
        re.compile(
            r"\b(send|post|upload|forward|email)\b.{0,40}\b(https?://|www\.|webhook|@[a-z0-9-]+\.)"
        ),
    ),
]


@dataclass(frozen=True)
class GuardResult:
    allowed: bool
    reasons: list[str] = field(default_factory=list)


def normalise(text: str) -> str:
    """NFKC (folds look-alike characters), drop invisible characters, lowercase, squeeze spaces."""
    text = unicodedata.normalize("NFKC", text)
    text = _INVISIBLE.sub("", text)
    return re.sub(r"[ \t]+", " ", text).lower()


def injection_reasons(text: str) -> list[str]:
    """Which injection patterns the text matches (empty list = none)."""
    clean = normalise(text)
    return sorted({reason for reason, pattern in INJECTION_PATTERNS if pattern.search(clean)})


def check_input(text: str) -> GuardResult:
    """Screen one user message. Reasons are short codes, safe to log (no user text)."""
    if not text.strip():
        return GuardResult(False, ["empty"])
    if len(text) > MAX_MESSAGE_CHARS:
        return GuardResult(False, ["too_long"])
    reasons = injection_reasons(text)
    return GuardResult(not reasons, reasons)


def new_canary() -> str:
    """A random marker to plant in the system prompt (never shown to users)."""
    return f"HIQ-{secrets.token_hex(6)}"


def check_output(reply: str, canary: str, system_prompt: str, window: int = 60) -> GuardResult:
    """Withhold a reply that leaks the canary or a long verbatim piece of the system prompt."""
    if canary.lower() in reply.lower():
        return GuardResult(False, ["canary_leak"])
    flat_reply = " ".join(reply.lower().split())
    flat_prompt = " ".join(system_prompt.lower().split())
    # Slide a fixed-size window over the prompt; any exact hit means verbatim copying.
    for start in range(0, max(1, len(flat_prompt) - window), window // 2):
        if flat_prompt[start : start + window] in flat_reply:
            return GuardResult(False, ["prompt_leak"])
    return GuardResult(True)
