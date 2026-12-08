"""Shared test fixtures. No test ever calls a real LLM API."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import fitz
import pytest
from fastapi.testclient import TestClient

from ai_engine.llm_providers import LLMError
from ai_engine.llm_router import LLMRouter


class FakeProvider:
    """A provider that returns canned JSON, or raises LLMError when fail=True."""

    def __init__(self, name: str, reply: dict[str, Any] | None = None, fail: bool = False):
        self.name = name
        self.reply = reply or {}
        self.fail = fail
        self.calls: list[str] = []

    def complete_json(self, system: str, user: str, temperature: float = 0.3) -> dict[str, Any]:
        self.calls.append(user)
        if self.fail:
            raise LLMError(f"{self.name} is down")
        return self.reply


class RoutingFakeProvider(FakeProvider):
    """Returns insights or questions depending on which prompt it receives."""

    def complete_json(self, system: str, user: str, temperature: float = 0.3) -> dict[str, Any]:
        self.calls.append(user)
        if "interview questions" in user:
            return {
                "questions": [
                    {
                        "question": "Explain a Python decorator.",
                        "type": "technical",
                        "level": "Easy",
                    },
                    "Describe your ML project.",
                ]
            }
        return {
            "summary": "Solid Python profile.",
            "strengths": ["Python"],
            "weaknesses": ["No NLP"],
            "opportunities": ["ML roles"],
            "threats": ["Competition"],
            "career_advice": "Build an NLP project.",
        }


def make_pdf(text: str) -> bytes:
    """Create a one-page PDF in memory containing the given text."""
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), text)
    data = doc.tobytes()
    doc.close()
    return data


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    """API client whose LLM router uses a fake provider."""
    from backend.main import app
    from backend.services import analyzer_service

    fake_router = LLMRouter(providers=[RoutingFakeProvider("fake")])
    monkeypatch.setattr(analyzer_service, "get_router", lambda: fake_router)
    with TestClient(app) as test_client:
        yield test_client
