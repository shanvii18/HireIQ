"""Speech to text with word timings, using Whisper on Groq's free tier.

The audio is sent to Groq and not kept anywhere by HireIQ. Whisper tends to tidy
up speech by dropping "um" and "uh"; a prompt written in a disfluent style is the
documented way to make it keep them, so the filler count is as faithful as the
model allows (still approximate, and the report says so).
"""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass
from typing import Any

from ai_engine.speech_metrics import Word

logger = logging.getLogger(__name__)

DEFAULT_MODEL = "whisper-large-v3-turbo"
# Shown to Whisper as "previous text": its style nudges the model to keep fillers.
DISFLUENT_PROMPT = "Umm, so, uh, let me think... I, I worked on, like, a project, hmm, yeah."


class TranscriptionError(Exception):
    """Speech to text failed or is not configured."""


@dataclass(frozen=True)
class Transcript:
    text: str
    words: list[Word]
    duration_seconds: float


def _get(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(key, default)
    value = getattr(obj, key, None)
    if value is None and getattr(obj, "model_extra", None):
        value = obj.model_extra.get(key)
    return default if value is None else value


def parse_transcription(raw: Any) -> Transcript:
    """Turn Groq's verbose_json reply (object or dict) into a Transcript."""
    words = [
        Word(
            str(_get(w, "word", "")).strip(),
            float(_get(w, "start", 0.0)),
            float(_get(w, "end", 0.0)),
        )
        for w in _get(raw, "words", []) or []
    ]
    words = [w for w in words if w.text]
    duration = float(_get(raw, "duration", 0.0) or (words[-1].end if words else 0.0))
    return Transcript(
        text=str(_get(raw, "text", "")).strip(), words=words, duration_seconds=duration
    )


def transcribe(audio: bytes, filename: str, client: Any = None) -> Transcript:
    """Transcribe one answer. Raises TranscriptionError on any failure."""
    if client is None:
        key = os.getenv("GROQ_API_KEY")
        if not key:
            raise TranscriptionError("GROQ_API_KEY is not set")
        from groq import Groq

        client = Groq(api_key=key, timeout=60, max_retries=1)
    try:
        raw = client.audio.transcriptions.create(
            model=os.getenv("WHISPER_MODEL", DEFAULT_MODEL),
            file=(filename, audio),
            language="en",
            prompt=DISFLUENT_PROMPT,
            response_format="verbose_json",
            timestamp_granularities=["word", "segment"],
            temperature=0.0,
        )
    except Exception as exc:  # SDK raises many error types; normalise them
        logger.warning("transcription failed: %s", type(exc).__name__)
        raise TranscriptionError(type(exc).__name__) from exc
    result = parse_transcription(raw)
    if _echoes_prompt(result.text):
        # On silence Whisper can repeat its prompt back; that is not the student's answer.
        return Transcript(text="", words=[], duration_seconds=result.duration_seconds)
    return result


def _echoes_prompt(text: str) -> bool:
    letters = "".join(c for c in text.lower() if c.isalpha())
    prompt = "".join(c for c in DISFLUENT_PROMPT.lower() if c.isalpha())
    # Short real answers ('yeah') may be inside the prompt, so only longer echoes count.
    return len(letters) >= 15 and (
        letters in prompt or (prompt in letters and len(letters) < len(prompt) + 20)
    )
