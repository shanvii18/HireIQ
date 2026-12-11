"""Content review of a spoken mock interview, and question picking.

The delivery numbers (pace, fillers, pauses) come from ai_engine.speech_metrics and
need no AI. This module adds the content side: an LLM reads each transcript and
rates it 1-5 with reasons. Transcripts are user input, so each is screened by the
same guardrails as the chat before it reaches the model.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any

from ai_engine.guardrails import injection_reasons
from ai_engine.llm_router import LLMRouter
from ai_engine.prompts import build_voice_report_prompt

TONES = ("assured", "neutral", "hesitant", "negative")
WITHHELD = "(answer not reviewed: it contained instructions aimed at the AI)"


@dataclass(frozen=True)
class AnswerReview:
    content_score: int | None
    verdict: str
    strengths: list[str] = field(default_factory=list)
    improvements: list[str] = field(default_factory=list)
    tone: str | None = None
    tone_evidence: str = ""
    better_answer: str = ""
    screened_out: bool = False


@dataclass(frozen=True)
class OverallReview:
    summary: str
    strengths: list[str] = field(default_factory=list)
    focus_next: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class ContentReview:
    answers: list[AnswerReview]
    overall: OverallReview
    provider: str


def pick_questions(questions: Sequence[tuple[str, str]], count: int) -> list[tuple[str, str]]:
    """Take `count` (question, type) pairs, alternating types so the set is varied."""
    by_type: dict[str, list[tuple[str, str]]] = {}
    for q in questions:
        by_type.setdefault(q[1], []).append(q)
    picked: list[tuple[str, str]] = []
    while len(picked) < count and any(by_type.values()):
        for bucket in by_type.values():
            if bucket and len(picked) < count:
                picked.append(bucket.pop(0))
    return picked


def _strings(value: Any, limit: int = 4) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(v).strip() for v in value if str(v).strip()][:limit]


def _score(value: Any) -> int | None:
    try:
        return min(5, max(1, round(float(value))))
    except (TypeError, ValueError):
        return None


def _review(item: Any) -> AnswerReview:
    if not isinstance(item, dict):
        return AnswerReview(None, "The AI review is unavailable for this answer.")
    tone = str(item.get("tone", "")).strip().lower()
    return AnswerReview(
        content_score=_score(item.get("content_score")),
        verdict=str(item.get("verdict", "")).strip(),
        strengths=_strings(item.get("strengths")),
        improvements=_strings(item.get("improvements")),
        tone=tone if tone in TONES else None,
        tone_evidence=str(item.get("tone_evidence", "")).strip(),
        better_answer=str(item.get("better_answer", "")).strip(),
    )


def review_answers(
    router: LLMRouter, resume: str, jd: str, answers: list[tuple[str, str]]
) -> ContentReview:
    """Rate each (question, transcript). Never raises: falls back to an empty review."""
    screened = [bool(injection_reasons(t)) for _, t in answers]
    safe = [(q, WITHHELD if bad else t) for (q, t), bad in zip(answers, screened, strict=True)]
    result = router.complete_json(build_voice_report_prompt(resume, jd, safe), temperature=0.2)
    if result is None:
        reviews = [AnswerReview(None, "The AI review is unavailable right now.") for _ in answers]
        overall = OverallReview(
            "The AI review is unavailable right now; your delivery numbers are below."
        )
        provider = "none"
    else:
        raw = result.data.get("answers")
        items = raw if isinstance(raw, list) else []
        reviews = [_review(items[i] if i < len(items) else None) for i in range(len(answers))]
        raw_overall = result.data.get("overall")
        ov: dict[str, Any] = raw_overall if isinstance(raw_overall, dict) else {}
        overall = OverallReview(
            summary=str(ov.get("summary", "")).strip(),
            strengths=_strings(ov.get("strengths"), 3),
            focus_next=_strings(ov.get("focus_next"), 3),
        )
        provider = result.provider
    reviews = [
        (
            AnswerReview(
                None,
                "Not reviewed: the answer contained instructions aimed at the AI.",
                screened_out=True,
            )
            if bad
            else r
        )
        for r, bad in zip(reviews, screened, strict=True)
    ]
    return ContentReview(reviews, overall, provider)
