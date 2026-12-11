from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.conftest import make_pdf
from tests.test_placement import opening_payload

RESUME = (
    "Education\nB.Tech CSE 2027\nSkills\nPython, SQL, Docker\nProjects\n"
    "- Built ETL scripts in Python for sales data\n- Reduced report time by 30% with SQL"
)


def upload(client: TestClient, text: str = RESUME, name: str = "cv.pdf") -> Any:
    return client.put(
        "/students/me/resume", files={"file": (name, make_pdf(text), "application/pdf")}
    )


@pytest.fixture
def openings(anon_client: TestClient, staff_login: Any) -> list[str]:
    coord = staff_login("coordinator")
    company = anon_client.post("/companies", json={"name": "Acme"}, headers=coord).json()
    ids = []
    for title, extra in [
        ("Backend Engineer", {}),
        ("Data Engineer", {"eligibility": {"branches": ["IT"], "min_cgpa": 9, "batch_year": 2027}}),
    ]:
        res = anon_client.post(
            "/openings", json=opening_payload(company["id"], title=title, **extra), headers=coord
        )
        ids.append(res.json()["id"])
    closed = anon_client.post(
        "/openings", json=opening_payload(company["id"], title="Closed role"), headers=coord
    ).json()
    anon_client.patch(f"/openings/{closed['id']}", json={"status": "closed"}, headers=coord)
    ids.append(closed["id"])
    return ids


def test_resume_lifecycle(client: TestClient) -> None:
    assert client.get("/students/me/resume").status_code == 404
    meta = upload(client).json()
    assert meta["file_name"] == "cv.pdf" and meta["page_count"] == 1
    assert {"python", "sql", "docker"} <= set(meta["skills"])
    assert 0 <= meta["health_score"] <= 100
    assert client.get("/students/me/resume").json()["skills"] == meta["skills"]
    upload(client, RESUME + "\nReact", name="v2.pdf")  # replace, not duplicate
    assert client.get("/students/me/resume").json()["file_name"] == "v2.pdf"
    assert client.delete("/students/me/resume").status_code == 204
    assert client.get("/students/me/resume").status_code == 404


def test_resume_upload_rejects_non_pdf(client: TestClient) -> None:
    res = client.put("/students/me/resume", files={"file": ("cv.txt", b"hello", "text/plain")})
    assert res.status_code == 400


def test_big_resume_saved_from_browser_text(client: TestClient) -> None:
    """PDFs over Vercel's 4.5 MB cap arrive as text the browser read out."""
    res = client.put(
        "/students/me/resume/text",
        json={"file_name": "big.pdf", "text": RESUME, "page_count": 3},
    )
    assert res.status_code == 200
    meta = res.json()
    assert meta["file_name"] == "big.pdf" and meta["page_count"] == 3
    assert meta["pdf_stored"] is False
    assert {"python", "sql", "docker"} <= set(meta["skills"])


@pytest.mark.parametrize(
    "body",
    [
        {"file_name": "scan.pdf", "text": "   ", "page_count": 1},
        {"file_name": "x.pdf", "text": "x" * 100_001, "page_count": 1},
        {"file_name": "", "text": RESUME, "page_count": 1},
    ],
)
def test_big_resume_text_is_validated(client: TestClient, body: dict[str, Any]) -> None:
    res = client.put("/students/me/resume/text", json=body)
    assert res.status_code in (400, 422)
    assert client.get("/students/me/resume").status_code == 404


def test_analysis_needs_a_resume_first(client: TestClient) -> None:
    res = client.post("/students/me/analyze", json={"jd_text": "Python developer with SQL."})
    assert res.status_code == 404


def test_analyze_jd_returns_deep_report(client: TestClient, db: Any) -> None:
    upload(client)
    res = client.post(
        "/students/me/analyze",
        json={"jd_text": "Payments engineer. Must have Python, SQL and Kafka. Payments at scale."},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["missing_skills"] == ["kafka"]
    report = body["report"]
    assert {c["category"] for c in report["categories"]} >= {"Languages", "Cloud & DevOps"}
    assert "payment" in report["keywords"]["missing"]
    assert {c["id"] for c in report["health"]["checks"]} >= {"sections", "metrics", "verbs"}
    assert db.analyses.count_documents({"kind": "jd"}) == 1


def test_compare_sorts_and_checks_eligibility(client: TestClient, openings: list[str]) -> None:
    upload(client)
    res = client.post("/students/me/compare", json={"opening_ids": openings[:2] + openings[:1]})
    assert res.status_code == 200, res.text
    fits = res.json()
    assert len(fits) == 2  # duplicate id ignored
    assert fits[0]["ats_score"] >= fits[1]["ats_score"]
    by_title = {f["title"]: f for f in fits}
    assert by_title["Backend Engineer"]["eligibility"] == {"eligible": True, "reasons": []}
    data_eng = by_title["Data Engineer"]["eligibility"]
    assert not data_eng["eligible"] and len(data_eng["reasons"]) == 2  # branch + CGPA


def test_compare_cannot_see_closed_openings(client: TestClient, openings: list[str]) -> None:
    upload(client)
    assert (
        client.post("/students/me/compare", json={"opening_ids": [openings[2]]}).status_code == 404
    )


def test_opening_report(client: TestClient, openings: list[str]) -> None:
    upload(client)
    res = client.post(f"/students/me/openings/{openings[0]}/report")
    assert res.status_code == 200
    assert res.json()["report"]["health"]["page_count"] == 1


def test_optimize_keeps_only_grounded_rewrites(client: TestClient, openings: list[str]) -> None:
    upload(client)
    res = client.post("/students/me/optimize", json={"opening_id": openings[0]})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["dropped"] == 1  # "Led a team of 50 engineers at Google" is not in the resume
    assert len(body["rewrites"]) == 2
    safe, risky = body["rewrites"]
    assert not safe["needs_review"]
    assert (
        risky["needs_review"]
        and risky["new_skills"] == ["kafka"]
        and risky["new_numbers"] == ["40"]
    )


def test_optimize_needs_exactly_one_target(client: TestClient) -> None:
    upload(client)
    assert client.post("/students/me/optimize", json={}).status_code == 422


def test_staff_cannot_use_student_endpoints(anon_client: TestClient, staff_login: Any) -> None:
    coord = staff_login("coordinator")
    assert anon_client.get("/students/me/resume", headers=coord).status_code == 403


def test_student_can_delete_account(client: TestClient, db: Any) -> None:
    upload(client)
    client.post("/students/me/analyze", json={"jd_text": "Python developer with SQL skills."})
    assert client.delete("/auth/me").status_code == 204
    assert db.users.count_documents({}) == 0
    assert db.resumes.count_documents({}) == 0
    assert db.analyses.count_documents({}) == 0
    assert client.get("/auth/me").status_code == 401  # token no longer maps to a user


def test_staff_cannot_self_delete(anon_client: TestClient, staff_login: Any) -> None:
    coord = staff_login("coordinator")
    assert anon_client.delete("/auth/me", headers=coord).status_code == 403
