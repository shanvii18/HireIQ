from types import SimpleNamespace

import pytest

from ai_engine.llm_providers import (
    GeminiProvider,
    GroqProvider,
    LLMError,
    OpenAIProvider,
    parse_json_object,
)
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
        {
            "questions": [
                "Plain?",
                {"text": "Dict?", "category": "Project", "level": "Hard"},
                {"x": 1},
                "",
            ]
        }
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


# ---- Providers with a fake SDK client (no network) ----


class _FakeChatClient:
    """Mimics the OpenAI-style SDK shape used by Groq and OpenAI clients."""

    def __init__(self, content: str | None = None, error: Exception | None = None) -> None:
        self.content = content
        self.error = error
        self.kwargs: dict[str, object] = {}
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    def _create(self, **kwargs: object) -> SimpleNamespace:
        self.kwargs = kwargs
        if self.error:
            raise self.error
        message = SimpleNamespace(content=self.content)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])


@pytest.mark.parametrize("provider_cls", [GroqProvider, OpenAIProvider])
def test_chat_provider_success(provider_cls: type, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GROQ_MODEL", "test-model")
    monkeypatch.setenv("OPENAI_MODEL", "test-model")
    provider = provider_cls()
    provider._client = _FakeChatClient(content='{"ok": true}')
    assert provider.complete_json("sys", "user") == {"ok": True}
    assert provider._client.kwargs["model"] == "test-model"
    assert provider._client.kwargs["response_format"] == {"type": "json_object"}


@pytest.mark.parametrize("provider_cls", [GroqProvider, OpenAIProvider])
def test_chat_provider_wraps_sdk_errors(provider_cls: type) -> None:
    provider = provider_cls()
    provider._client = _FakeChatClient(error=TimeoutError("slow"))
    with pytest.raises(LLMError, match="request failed: TimeoutError"):
        provider.complete_json("sys", "user")


def test_gemini_provider_success_and_error() -> None:
    calls: dict[str, object] = {}

    def generate_content(**kwargs: object) -> SimpleNamespace:
        calls.update(kwargs)
        return SimpleNamespace(text='{"ok": 1}')

    provider = GeminiProvider()
    provider._client = SimpleNamespace(models=SimpleNamespace(generate_content=generate_content))
    assert provider.complete_json("sys", "user") == {"ok": 1}
    assert calls["contents"] == "user"

    def boom(**kwargs: object) -> None:
        raise ConnectionError("down")

    provider._client = SimpleNamespace(models=SimpleNamespace(generate_content=boom))
    with pytest.raises(LLMError, match="Gemini request failed"):
        provider.complete_json("sys", "user")


def test_gemini_missing_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with pytest.raises(LLMError, match="GEMINI_API_KEY"):
        GeminiProvider().complete_json("s", "u")
