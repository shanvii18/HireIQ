"""Failures must reach the browser as readable replies, never as a dropped request."""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from ai_engine import preprocessing
from backend.config import get_settings
from backend.main import app

ORIGIN = get_settings().allowed_origins[0]


@pytest.fixture
def boom_route() -> Iterator[str]:
    path = "/__test_boom"

    @app.get(path)
    def boom() -> None:
        raise RuntimeError("simulated bug")

    yield path
    app.router.routes[:] = [r for r in app.router.routes if getattr(r, "path", None) != path]


def test_unexpected_error_is_json_with_cors_headers(boom_route: str) -> None:
    client = TestClient(app, raise_server_exceptions=False)
    res = client.get(boom_route, headers={"Origin": ORIGIN})
    assert res.status_code == 500
    assert res.json() == {"detail": "Something went wrong on our side. Please try again."}
    # Without this header the browser hides the reply and the UI can only
    # report "cannot reach the server".
    assert res.headers["access-control-allow-origin"] == ORIGIN
    assert "simulated bug" not in res.text  # internals are logged, not shown


def test_text_processing_survives_missing_wordnet(monkeypatch: pytest.MonkeyPatch) -> None:
    class Broken:
        def lemmatize(self, word: str) -> str:
            raise LookupError("wordnet missing")

    import nltk.stem

    # preprocessing imports the class lazily from nltk.stem, so patch it there.
    monkeypatch.setattr(nltk.stem, "WordNetLemmatizer", Broken)
    preprocessing._get_lemmatizer.cache_clear()
    try:
        assert preprocessing.lemmatize_text("python apis") == "python apis"
    finally:
        preprocessing._get_lemmatizer.cache_clear()
