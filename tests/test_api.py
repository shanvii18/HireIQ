from fastapi.testclient import TestClient

from backend.schemas import AnalyzeResponse
from tests.conftest import make_pdf

RESUME = "Python developer with SQL and AWS experience building machine learning models."
JD = "We need a Python engineer with NLP and deep learning experience."


def test_health(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/").status_code == 200


def test_analyze_text_returns_valid_schema(client: TestClient) -> None:
    res = client.post("/analyze/", json={"resume_text": RESUME, "jd_text": JD})
    assert res.status_code == 200, res.text
    body = AnalyzeResponse.model_validate(res.json())
    # Required skills now come from the JD: python, deep learning, nlp.
    assert body.matched_skills == ["python"]
    assert body.missing_skills == ["deep learning", "nlp"]
    assert 0 <= body.ats_score <= 100
    assert body.strengths == ["Python"]
    assert body.advice == "Build an NLP project."
    assert body.questions[0].type == "Technical"
    assert body.llm_used == "fake"


def test_analyze_rejects_short_text(client: TestClient) -> None:
    res = client.post("/analyze/", json={"resume_text": "short", "jd_text": JD})
    assert res.status_code == 422


def test_upload_pdf(client: TestClient) -> None:
    res = client.post(
        "/upload-analyze",
        files={"file": ("cv.pdf", make_pdf(RESUME), "application/pdf")},
        data={"jd_text": JD},
    )
    assert res.status_code == 200, res.text
    assert "python" in res.json()["matched_skills"]


def test_upload_non_pdf_is_400(client: TestClient) -> None:
    res = client.post(
        "/upload-analyze",
        files={"file": ("cv.txt", b"plain text", "text/plain")},
        data={"jd_text": JD},
    )
    assert res.status_code == 400
    assert res.json()["detail"] == "Only PDF files are supported."


def test_upload_too_large_is_413(client: TestClient, monkeypatch) -> None:
    from backend import config

    monkeypatch.setattr(config.Settings, "max_upload_bytes", property(lambda self: 100))
    res = client.post(
        "/upload-analyze",
        files={"file": ("cv.pdf", make_pdf(RESUME), "application/pdf")},
        data={"jd_text": JD},
    )
    assert res.status_code == 413


def test_cors_allows_frontend_origin(client: TestClient) -> None:
    res = client.options(
        "/analyze/",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST"},
    )
    assert res.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_cors_blocks_unknown_origin(client: TestClient) -> None:
    res = client.options(
        "/analyze/",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in res.headers
