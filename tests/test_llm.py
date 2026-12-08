import pytest

from ai_engine.llm_providers import GroqProvider, LLMError, parse_json_object
from ai_engine.llm_router import LLMRouter, providers_from_env
from backend.services.analyzer_service import normalize_questions
from tests.conftest import FakeProvider

# ---- JSON parsing ----


def test_parse_plain_json() -> None:
    assert parse_json_object('{"a": 1}') == {"a": 1}


def test_parse_json_inside_code_fence() -> None:
    assert parse_json_object('```json\n{"a": 1}\n```') == {"a": 1}


@pytest.mark.parametrize("bad", ["not json", "[1, 2]", ""])
def test_parse_rejects_invalid(bad: str) -> None:
    with pytest.raises(LLMError):
        parse_json_object(bad)


# ---- Router fallback ----


def test_router_uses_first_working_provider() -> None:
    down = FakeProvider("groq", fail=True)
    up = FakeProvider("gemini", reply={"summary": "ok"})
    result = LLMRouter([down, up]).generate_insights("r", "j", {})
    assert result.provider == "gemini"
    assert result.data == {"summary": "ok"}
    assert len(down.calls) == 1


def test_router_returns_fallback_when_all_fail() -> None:
    router = LLMRouter([FakeProvider("groq", fail=True), FakeProvider("gemini", fail=True)])
    insights = router.generate_insights("r", "j", {})
    questions = router.generate_questions("r", "j", [])
    assert insights.provider == "none" and insights.data["strengths"] == []
    assert questions.provider == "none" and questions.data == {"questions": []}


def test_providers_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_PROVIDERS", "gemini, groq, bogus")
    assert [p.name for p in providers_from_env()] == ["gemini", "groq"]


def test_legacy_single_provider_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("LLM_PROVIDERS", raising=False)
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    assert [p.name for p in providers_from_env()] == ["groq"]


def test_missing_key_raises_llm_error_not_crash(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    with pytest.raises(LLMError, match="GROQ_API_KEY"):
        GroqProvider().complete_json("s", "u")


# ---- Question normalisation (LLM output schema) ----


def test_normalize_mixed_shapes() -> None:
    qs = normalize_questions(
        {"questions": ["Plain?", {"text": "Dict?", "category": "Project", "level": "Hard"}, {"x": 1}, ""]}
    )
    assert [(q.question, q.type, q.level) for q in qs] == [
        ("Plain?", "General", None),
        ("Dict?", "Project-based", "Hard"),
    ]


def test_normalize_grouped_dict() -> None:
    qs = normalize_questions({"interview_questions": {"technical": ["A?"], "skill_gap": ["B?"]}})
    assert [q.question for q in qs] == ["A?", "B?"]


def test_normalize_garbage() -> None:
    assert normalize_questions({"questions": 42}) == []
    assert normalize_questions({}) == []
