"""Validate the LLM's resume-rewrite suggestions before a student sees them.

The prompt tells the model never to invent anything, but a prompt is a request,
not a guarantee. These deterministic checks catch the two failures that would
hurt a student most:

1. A rewrite whose "original" is not in the resume (the model made it up):
   dropped.
2. A rewrite that adds a skill or a number the student never wrote: kept, but
   flagged so the UI can say "only use this if it is true".
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from ai_engine.preprocessing import clean_text
from ai_engine.skills import extract_skills

_NUMBER = re.compile(r"\d+(?:[.,]\d+)?")
_PLACEHOLDER = re.compile(r"\[[^\]]{1,40}\]")
MAX_REWRITES = 6


@dataclass(frozen=True)
class Rewrite:
    original: str
    improved: str
    reason: str
    new_skills: list[str] = field(default_factory=list)
    new_numbers: list[str] = field(default_factory=list)

    @property
    def needs_review(self) -> bool:
        return bool(self.new_skills or self.new_numbers)


@dataclass(frozen=True)
class Optimization:
    headline: str
    rewrites: list[Rewrite]
    keywords_to_add: list[str]
    tips: list[str]
    dropped: int
    """Suggestions removed because their 'original' text is not in the resume."""


def _str_list(value: Any, limit: int = 8) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(v).strip() for v in value if isinstance(v, str | int | float) and str(v).strip()][
        :limit
    ]


def _in_resume(snippet: str, resume_clean: str) -> bool:
    """Whitespace/punctuation-insensitive containment check."""
    s = clean_text(snippet)
    return len(s) >= 12 and s in resume_clean


def check_rewrite(
    original: str, improved: str, resume_skills: set[str]
) -> tuple[list[str], list[str]]:
    """Skills and numbers that appear in `improved` but not in the student's text."""
    new_skills = [s for s in extract_skills(improved) if s not in resume_skills]
    without_placeholders = _PLACEHOLDER.sub(" ", improved)
    old_numbers = set(_NUMBER.findall(original))
    new_numbers = [n for n in _NUMBER.findall(without_placeholders) if n not in old_numbers]
    return new_skills, list(dict.fromkeys(new_numbers))


def validate_optimization(data: dict[str, Any], resume_text: str) -> Optimization:
    resume_clean = clean_text(resume_text)
    resume_skills = set(extract_skills(resume_text))
    rewrites: list[Rewrite] = []
    dropped = 0
    raw = data.get("rewrites")
    for item in raw if isinstance(raw, list) else []:
        if not isinstance(item, dict):
            continue
        original = str(item.get("original") or "").strip()
        improved = str(item.get("improved") or "").strip()
        if not original or not improved:
            continue
        if not _in_resume(original, resume_clean):
            dropped += 1
            continue
        new_skills, new_numbers = check_rewrite(original, improved, resume_skills)
        rewrites.append(
            Rewrite(
                original=original,
                improved=improved,
                reason=str(item.get("reason") or "").strip(),
                new_skills=new_skills,
                new_numbers=new_numbers,
            )
        )
        if len(rewrites) == MAX_REWRITES:
            break
    return Optimization(
        headline=str(data.get("headline") or "").strip(),
        rewrites=rewrites,
        keywords_to_add=_str_list(data.get("keywords_to_add")),
        tips=_str_list(data.get("tips")),
        dropped=dropped,
    )
