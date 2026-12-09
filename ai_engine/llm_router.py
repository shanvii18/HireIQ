"""Routes LLM calls through an ordered list of providers with automatic fallback.

Example: LLM_PROVIDERS="groq,gemini" tries Groq first and uses Gemini only if
Groq fails (missing key, rate limit, timeout, bad JSON). If every provider
fails, a safe fallback payload is returned so the API still responds.
"""

from __future__ import annotations

import logging
import os
from dataclasses import dataclass
from typing import Any

from ai_engine.llm_providers import PROVIDER_REGISTRY, LLMError, LLMProvider
from ai_engine.prompts import (
    SYSTEM_JSON_ONLY,
    build_insights_prompt,
    build_optimize_prompt,
    build_questions_prompt,
)

logger = logging.getLogger(__name__)

DEFAULT_PROVIDERS = "groq,gemini"

FALLBACK_INSIGHTS: dict[str, Any] = {
    "summary": "AI insights are temporarily unavailable.",
    "strengths": [],
    "weaknesses": [],
    "opportunities": [],
    "threats": [],
    "role_fit": [],
    "career_advice": "Please try again later.",
}


@dataclass(frozen=True)
class LLMResult:
    """What a routed call returns: which provider answered, and the parsed JSON."""

    provider: str
    data: dict[str, Any]


def providers_from_env() -> list[LLMProvider]:
    """Build providers from LLM_PROVIDERS (comma-separated), skipping unknown names.

    LLM_PROVIDER (singular, the old setting) is still read for backward compatibility.
    """
    raw = os.getenv("LLM_PROVIDERS") or os.getenv("LLM_PROVIDER") or DEFAULT_PROVIDERS
    providers: list[LLMProvider] = []
    for name in (part.strip().lower() for part in raw.split(",")):
        if name in PROVIDER_REGISTRY:
            providers.append(PROVIDER_REGISTRY[name]())
        elif name:
            logger.warning("Unknown LLM provider %r ignored", name)
    return providers


class LLMRouter:
    """Tries each provider in order and returns the first successful answer."""

    def __init__(self, providers: list[LLMProvider] | None = None) -> None:
        self.providers = providers if providers is not None else providers_from_env()

    def complete_json(self, user_prompt: str, temperature: float = 0.3) -> LLMResult | None:
        """Return the first provider's successful reply, or None if all fail."""
        for provider in self.providers:
            try:
                data = provider.complete_json(SYSTEM_JSON_ONLY, user_prompt, temperature)
                return LLMResult(provider=provider.name, data=data)
            except LLMError as exc:
                logger.warning("LLM provider %s failed: %s", provider.name, exc)
        return None

    def generate_insights(self, resume: str, jd: str, scores: dict[str, Any]) -> LLMResult:
        """SWOT-style insights. Never raises: falls back to FALLBACK_INSIGHTS."""
        result = self.complete_json(build_insights_prompt(resume, jd, scores), temperature=0.3)
        return result or LLMResult(provider="none", data=dict(FALLBACK_INSIGHTS))

    def generate_questions(self, resume: str, jd: str, missing_skills: list[str]) -> LLMResult:
        """Interview questions. Never raises: falls back to an empty list."""
        prompt = build_questions_prompt(resume, jd, missing_skills)
        result = self.complete_json(prompt, temperature=0.5)
        return result or LLMResult(provider="none", data={"questions": []})

    def generate_optimization(self, resume: str, jd: str, missing_skills: list[str]) -> LLMResult:
        """Resume rewrite suggestions. Never raises: falls back to an empty result."""
        prompt = build_optimize_prompt(resume, jd, missing_skills)
        result = self.complete_json(prompt, temperature=0.4)
        return result or LLMResult(provider="none", data={})
