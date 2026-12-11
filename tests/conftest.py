"""Shared test fixtures. No test ever calls a real LLM API."""

from __future__ import annotations

import os

# Set before any backend import: tests must never reach the real Atlas cluster
# from .env, and need a fixed signing key. (load_dotenv never overrides these.)
os.environ["MONGODB_URI"] = ""
os.environ["JWT_SECRET"] = "test-only-secret-" + "x" * 32
# Blank every LLM key: if a test ever bypasses the fake router, the real
# providers fail fast on the missing key instead of calling a paid/free API.
for _key in ("GROQ_API_KEY", "GEMINI_API_KEY", "OPENAI_API_KEY", "S3_BUCKET", "S3_ACCESS_KEY_ID"):
    os.environ[_key] = ""

from collections.abc import Callable, Iterator
from typing import Any

import fitz
import mongomock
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
        if "improve their resume" in user:
            return {
                "headline": "Python developer focused on data pipelines.",
                "rewrites": [
                    {
                        "original": "Built ETL scripts in Python for sales data",
                        "improved": "Built Python ETL pipelines processing [N] sales records daily",
                        "reason": "Shows scale",
                    },
                    {
                        "original": "Built ETL scripts in Python for sales data",
                        "improved": "Engineered Kafka streaming ETL cutting latency by 40%",
                        "reason": "Adds impact",
                    },
                    {
                        "original": "Led a team of 50 engineers at Google",
                        "improved": "Led 50 engineers",
                        "reason": "made up",
                    },
                ],
                "keywords_to_add": ["docker"],
                "tips": ["Add a GitHub link"],
            }
        if "reviewing a candidate's spoken" in user:
            return {
                "answers": [
                    {
                        "index": 1,
                        "content_score": 4,
                        "verdict": "Clear answer with a real project.",
                        "strengths": ["Names the model and the data"],
                        "improvements": ["Give the accuracy number"],
                        "tone": "Assured",
                        "tone_evidence": "I built",
                        "better_answer": "I built a crop yield model in scikit-learn that ...",
                    }
                ],
                "overall": {
                    "summary": "Good start.",
                    "strengths": ["Specific"],
                    "focus_next": ["Fewer fillers"],
                },
            }
        if "interview questions" in user or "spoken mock interview for the job" in user:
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
def db() -> Any:
    """A fresh in-memory MongoDB for each test (mongomock), with real indexes."""
    from backend.db import ensure_indexes

    database = mongomock.MongoClient().hireiq_test
    ensure_indexes(database)
    return database


@pytest.fixture
def anon_client(monkeypatch: pytest.MonkeyPatch, db: Any) -> Iterator[TestClient]:
    """API client (not signed in) with a fake LLM and the in-memory database."""
    from backend import deps
    from backend.db import get_db
    from backend.main import app
    from backend.services import analyzer_service

    fake_router = LLMRouter(providers=[RoutingFakeProvider("fake")])
    monkeypatch.setattr(analyzer_service, "get_router", lambda: fake_router)
    app.dependency_overrides[get_db] = lambda: db
    deps.login_limiter.reset()
    deps.analysis_limiter.reset()
    deps.chat_limiter.reset()
    from backend.storage import get_store

    get_store.cache_clear()  # storage off unless a test turns it on
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


STUDENT = {
    "name": "Rohan Mehta",
    "email": "rohan@example.edu",
    "password": "correct-horse-1",
    "branch": "CSE",
    "batch_year": 2027,
    "cgpa": 8.1,
}


def signup_student(client: TestClient, **overrides: Any) -> dict[str, Any]:
    """Sign up a student; returns the token response JSON."""
    res = client.post("/auth/signup", json={**STUDENT, **overrides})
    assert res.status_code == 201, res.text
    body: dict[str, Any] = res.json()
    return body


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def make_staff(db: Any, role: str, email: str, company_id: Any = None) -> None:
    """Insert a recruiter/coordinator directly (as the bootstrap script would)."""
    from backend.auth_schemas import StaffCreate
    from backend.repositories import users

    data = StaffCreate(name=f"{role} user", email=email, password="staff-pass-123", role=role)
    users.create_staff(db, data, company_id)


def login(client: TestClient, email: str, password: str = "staff-pass-123") -> dict[str, str]:
    res = client.post("/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return bearer(res.json()["access_token"])


@pytest.fixture
def staff_login(anon_client: TestClient, db: Any) -> Callable[..., dict[str, str]]:
    """Create a staff user and return their auth headers: staff_login("coordinator")."""

    def _make(role: str, email: str | None = None, company_id: Any = None) -> dict[str, str]:
        address = email or f"{role}@example.edu"
        make_staff(db, role, address, company_id)
        return login(anon_client, address)

    return _make


@pytest.fixture
def client(anon_client: TestClient) -> TestClient:
    """Signed-in student client: every request carries the student's token."""
    token = signup_student(anon_client)["access_token"]
    anon_client.headers.update(bearer(token))
    return anon_client
