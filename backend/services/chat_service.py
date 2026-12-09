"""Holds the chat model for the interview bot (built once; tests swap it out)."""

from __future__ import annotations

from functools import lru_cache
from typing import Any

from ai_engine.interview_chat import default_model


@lru_cache(maxsize=1)
def get_chat_model() -> Any:
    """The LangChain chat model with fallbacks, or None if no LLM key is configured."""
    return default_model()
