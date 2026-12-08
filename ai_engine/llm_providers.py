"""LLM provider adapters.

Each provider exposes one method, ``complete_json``, that sends a system and a
user prompt and returns the model's reply parsed as a JSON object (``dict``).

Design notes:
- API clients are created lazily (on first use), so importing this module never
  fails when an API key is missing. Only the providers you actually call need keys.
- Every failure is raised as ``LLMError`` so the router can try the next provider.
"""

from __future__ import annotations

import json
import os
import re
from typing import Any, Protocol

DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"
DEFAULT_GEMINI_MODEL = "gemini-2.5-flash"
DEFAULT_OPENAI_MODEL = "gpt-4o-mini"

_CODE_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)


class LLMError(Exception):
    """Raised when a provider is not configured, the call fails, or JSON is invalid."""


class LLMProvider(Protocol):
    """Interface every provider implements."""

    name: str

    def complete_json(self, system: str, user: str, temperature: float = 0.3) -> dict[str, Any]:
        """Return the model reply parsed into a JSON object."""
        ...


def parse_json_object(raw: str) -> dict[str, Any]:
    """Parse an LLM reply into a dict, tolerating ```json code fences.

    Raises:
        LLMError: if the text is not a JSON object.
    """
    cleaned = _CODE_FENCE.sub("", raw.strip()).strip()
    try:
        data = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise LLMError(f"Model did not return valid JSON: {exc.msg}") from exc
    if not isinstance(data, dict):
        raise LLMError("Model returned JSON, but not an object")
    return data


def _require_key(env_var: str) -> str:
    key = os.getenv(env_var)
    if not key:
        raise LLMError(f"{env_var} is not set")
    return key


class GroqProvider:
    """Groq Cloud (free tier). Model is set with GROQ_MODEL."""

    name = "groq"

    def __init__(self) -> None:
        self._client: Any = None

    def _get_client(self) -> Any:
        if self._client is None:
            from groq import Groq

            self._client = Groq(api_key=_require_key("GROQ_API_KEY"), timeout=60)
        return self._client

    def complete_json(self, system: str, user: str, temperature: float = 0.3) -> dict[str, Any]:
        try:
            response = self._get_client().chat.completions.create(
                model=os.getenv("GROQ_MODEL", DEFAULT_GROQ_MODEL),
                messages=[
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
                temperature=temperature,
                response_format={"type": "json_object"},
            )
        except LLMError:
            raise
        except Exception as exc:  # SDK raises many error types; normalise them.
            raise LLMError(f"Groq request failed: {type(exc).__name__}") from exc
        return parse_json_object(response.choices[0].message.content or "")


class GeminiProvider:
    """Google Gemini API (free tier from Google AI Studio). Model is set with GEMINI_MODEL."""

    name = "gemini"

    def __init__(self) -> None:
        self._client: Any = None

    def _get_client(self) -> Any:
        if self._client is None:
            from google import genai

            self._client = genai.Client(api_key=_require_key("GEMINI_API_KEY"))
        return self._client

    def complete_json(self, system: str, user: str, temperature: float = 0.3) -> dict[str, Any]:
        try:
            from google.genai import types

            response = self._get_client().models.generate_content(
                model=os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL),
                contents=user,
                config=types.GenerateContentConfig(
                    system_instruction=system,
                    temperature=temperature,
                    response_mime_type="application/json",
                ),
            )
        except LLMError:
            raise
        except Exception as exc:
            raise LLMError(f"Gemini request failed: {type(exc).__name__}") from exc
        return parse_json_object(response.text or "")


class OpenAIProvider:
    """OpenAI (paid). Off by default; enable by adding "openai" to LLM_PROVIDERS."""

    name = "openai"

    def __init__(self) -> None:
        self._client: Any = None

    def _get_client(self) -> Any:
        if self._client is None:
            from openai import OpenAI

            self._client = OpenAI(api_key=_require_key("OPENAI_API_KEY"), timeout=60)
        return self._client

    def complete_json(self, system: str, user: str, temperature: float = 0.3) -> dict[str, Any]:
        try:
            response = self._get_client().chat.completions.create(
                model=os.getenv("OPENAI_MODEL", DEFAULT_OPENAI_MODEL),
                messages=[
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
                temperature=temperature,
                response_format={"type": "json_object"},
            )
        except LLMError:
            raise
        except Exception as exc:
            raise LLMError(f"OpenAI request failed: {type(exc).__name__}") from exc
        return parse_json_object(response.choices[0].message.content or "")


PROVIDER_REGISTRY: dict[str, type[GroqProvider] | type[GeminiProvider] | type[OpenAIProvider]] = {
    "groq": GroqProvider,
    "gemini": GeminiProvider,
    "openai": OpenAIProvider,
}
