"""Public demo, guest checks and visitor counting (decision 68).

The write test walks every route the app has, so a route added later is
covered without editing this file.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from ai_engine.llm_router import LLMRouter
from backend import deps
from backend.config import get_settings
from backend.main import app
from backend.routes.public import DEMO_EMAILS
from backend.services import analyzer_service
from scripts.seed_demo import EMAIL_DOMAIN, seed
from tests.conftest import FakeProvider, bearer, signup_student
from tests.test_students import upload

VISITOR = "visitor-0123456789abcdef"
# Routes anyone may call without a session; a demo token changes nothing for them.
PUBLIC_WRITES = {"/auth/login", "/auth/signup", "/auth/demo", "/guest/check", "/visits"}
RESUME = "Python, SQL, data structures, algorithms, OOP, DBMS, Git. Built a Flask REST API."


@pytest.fixture
def demo_on(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("DEMO_ENABLED", "true")
    get_settings.cache_clear()
    deps.demo_login_limiter.reset()
    deps.guest_limiter.reset()
    yield
    monkeypatch.delenv("DEMO_ENABLED")
    get_settings.cache_clear()


@pytest.fixture
def llm(monkeypatch: pytest.MonkeyPatch) -> FakeProvider:
    """A fake LLM that records every call: demo and guest flows must make none."""
    provider = FakeProvider("fake", reply={"summary": "x"})
    monkeypatch.setattr(analyzer_service, "get_router", lambda: LLMRouter(providers=[provider]))
    return provider


@pytest.fixture
def world(anon_client: TestClient, db: Any, staff_login: Any, demo_on: None) -> dict[str, Any]:
    """Seeded demo data next to real data: a real company, opening and student with a resume."""
    seed(db, "demo-pass-123", count=8)
    real_coord = staff_login("coordinator", "real-coord@college.edu")
    company = anon_client.post(
        "/companies", json={"name": "Real Corp", "industry": "SaaS"}, headers=real_coord
    ).json()
    opening = anon_client.post(
        "/openings",
        headers=real_coord,
        json={
            "company_id": company["id"],
            "title": "Real Backend Role",
            "employment_type": "Full-time",
            "jd_text": "Backend engineer for our payments team. Must have Python and SQL. Git required.",
            "eligibility": {"branches": [], "min_cgpa": 0, "batch_year": 2027},
        },
    ).json()
    student = signup_student(anon_client, email="real.student@college.edu")
    upload_headers = bearer(student["access_token"])
    anon_client.headers.update(upload_headers)
    upload(anon_client, RESUME)
    anon_client.headers.pop("Authorization")

    tokens = {}
    for role in ("recruiter", "coordinator"):
        res = anon_client.post("/auth/demo", json={"role": role}, headers={"X-Visitor-Id": VISITOR})
        assert res.status_code == 200, res.text
        assert res.json()["user"]["demo"] is True
        tokens[role] = bearer(res.json()["access_token"])
    demo_opening = db.openings.find_one({"demo": True, "title": "Backend Engineer (Python)"})
    return {
        "real_coord": real_coord,
        "real_company": company,
        "real_opening": opening,
        "real_student_id": student["user"]["id"],
        "demo": tokens,
        "demo_opening_id": str(demo_opening["_id"]),
        "demo_company_id": str(demo_opening["company_id"]),
    }


def _fill(path: str, world: dict[str, Any]) -> str:
    values = {
        "opening_id": world["demo_opening_id"],
        "company_id": world["demo_company_id"],
        "student_id": world["real_student_id"],
    }
    return re.sub(r"\{(\w+)\}", lambda m: values.get(m.group(1), "000000000000000000000000"), path)


def _snapshot(db: Any) -> dict[str, int]:
    return {
        name: db[name].count_documents({})
        for name in db.list_collection_names()
        if name != "visitors"
    }


# ---------- read-only ----------


@pytest.mark.parametrize("role", ["recruiter", "coordinator"])
def test_demo_is_blocked_from_every_write_route(
    anon_client: TestClient, db: Any, world: dict[str, Any], llm: FakeProvider, role: str
) -> None:
    before = _snapshot(db)
    checked = 0
    # The OpenAPI schema lists every route, including those of included routers.
    for path, operations in app.openapi()["paths"].items():
        if path in PUBLIC_WRITES:
            continue
        for method in {m.upper() for m in operations} - {"GET", "HEAD", "OPTIONS"}:
            if (method, path) in deps.DEMO_ALLOWED_WRITES:
                continue
            res = anon_client.request(
                method, _fill(path, world), headers=world["demo"][role], json={}
            )
            assert res.status_code == 403, (method, path, res.status_code, res.text)
            checked += 1
    assert checked >= 20  # every write route of the app was tried
    assert _snapshot(db) == before  # nothing was written
    assert llm.calls == []  # and no LLM quota was spent


def test_demo_allowed_writes_do_not_write(
    anon_client: TestClient, db: Any, world: dict[str, Any]
) -> None:
    before = _snapshot(db)
    res = anon_client.post(
        "/skills/preview",
        json={"jd_text": "Must have Python and SQL."},
        headers=world["demo"]["coordinator"],
    )
    assert res.status_code == 200
    assert _snapshot(db) == before


def test_demo_staff_signing_in_with_a_password_is_read_only_too(
    anon_client: TestClient, world: dict[str, Any]
) -> None:
    res = anon_client.post(
        "/auth/login",
        json={"email": f"coordinator@{EMAIL_DOMAIN}", "password": "demo-pass-123"},
    )
    headers = bearer(res.json()["access_token"])
    blocked = anon_client.post("/companies", json={"name": "X", "industry": "Y"}, headers=headers)
    assert blocked.status_code == 403


# ---------- demo sees only demo data, real users only real data ----------


def test_demo_coordinator_sees_only_demo_records(
    anon_client: TestClient, db: Any, world: dict[str, Any]
) -> None:
    h = world["demo"]["coordinator"]
    companies = anon_client.get("/companies", headers=h).json()
    assert companies and all(c["name"].endswith("(demo)") for c in companies)
    openings = anon_client.get("/openings", headers=h).json()
    assert openings and world["real_opening"]["id"] not in {o["id"] for o in openings}
    assert anon_client.get(f"/openings/{world['real_opening']['id']}", headers=h).status_code == 404
    staff = anon_client.get("/auth/staff", headers=h).json()
    assert staff and all(s["email"].endswith(EMAIL_DOMAIN) for s in staff)
    ov = anon_client.get("/coordinator/overview", headers=h).json()
    assert ov["students"] == db.users.count_documents({"role": "student", "demo": True})
    assert ov["companies"] == db.companies.count_documents({"demo": True})
    assert anon_client.get("/coordinator/stats", headers=h).status_code == 404


def test_demo_recruiter_ranks_only_demo_students(
    anon_client: TestClient, world: dict[str, Any]
) -> None:
    h = world["demo"]["recruiter"]
    res = anon_client.get(
        f"/recruiter/openings/{world['demo_opening_id']}/shortlist?top=50", headers=h
    )
    assert res.status_code == 200
    ids = {c["student_id"] for c in res.json()["top"]}
    assert ids and world["real_student_id"] not in ids
    resume = anon_client.get(
        f"/recruiter/openings/{world['demo_opening_id']}/candidates/{world['real_student_id']}/resume",
        headers=h,
    )
    assert resume.status_code == 404
    assert (
        anon_client.get(
            f"/recruiter/openings/{world['real_opening']['id']}/shortlist", headers=h
        ).status_code
        == 404
    )


def test_real_users_never_see_or_change_demo_data(
    anon_client: TestClient, world: dict[str, Any]
) -> None:
    h = world["real_coord"]
    assert [c["name"] for c in anon_client.get("/companies", headers=h).json()] == ["Real Corp"]
    assert anon_client.get(f"/openings/{world['demo_opening_id']}", headers=h).status_code == 404
    edit = anon_client.patch(
        f"/companies/{world['demo_company_id']}", json={"industry": "X"}, headers=h
    )
    assert edit.status_code == 404
    gone = anon_client.delete(f"/openings/{world['demo_opening_id']}", headers=h)
    assert gone.status_code == 404
    real_rank = anon_client.get(
        f"/recruiter/openings/{world['real_opening']['id']}/shortlist", headers=h
    ).json()
    assert {c["student_id"] for c in real_rank["top"]} == {world["real_student_id"]}


# ---------- switch and limits ----------


def test_demo_switch_off(
    anon_client: TestClient, world: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("DEMO_ENABLED", "false")
    get_settings.cache_clear()
    assert anon_client.get("/demo/status").json() == {"enabled": False}
    assert anon_client.post("/auth/demo", json={"role": "recruiter"}).status_code == 404
    # A demo token issued while it was on stops working at once.
    assert anon_client.get("/companies", headers=world["demo"]["coordinator"]).status_code == 401


def test_demo_login_is_rate_limited_and_needs_seed(anon_client: TestClient, demo_on: None) -> None:
    assert anon_client.post("/auth/demo", json={"role": "student"}).status_code == 422
    first = anon_client.post("/auth/demo", json={"role": "coordinator"})
    assert first.status_code == 503  # not seeded yet: a clear message, not a crash
    for _ in range(8):
        anon_client.post("/auth/demo", json={"role": "coordinator"})
    assert anon_client.post("/auth/demo", json={"role": "coordinator"}).status_code == 429


def test_demo_emails_match_the_seed() -> None:
    assert all(e.endswith(f"@{EMAIL_DOMAIN}") for e in DEMO_EMAILS.values())


# ---------- guest checks ----------


def test_guest_check_scores_without_ai_or_storage(
    anon_client: TestClient, db: Any, llm: FakeProvider, demo_on: None
) -> None:
    res = anon_client.post(
        "/guest/check",
        data={"resume_text": RESUME, "company": "Google", "role": "sde1"},
        headers={"X-Visitor-Id": VISITOR},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["llm_used"] == "locked"
    assert body["strengths"] == [] and body["questions"] == [] and body["advice"] == ""
    assert body["ats_score"] > 0 and "data structures" in body["matched_skills"]
    assert body["report"]["health"]["checks"]
    assert llm.calls == []
    assert db.resumes.count_documents({}) == 0 and db.analyses.count_documents({}) == 0
    assert db.visitors.find_one({"_id": VISITOR})["guest_checks"] == 1


def test_guest_check_validates_input(anon_client: TestClient, demo_on: None) -> None:
    assert anon_client.post("/guest/check", data={"resume_text": RESUME}).status_code == 422
    short = anon_client.post("/guest/check", data={"resume_text": "hi", "role": "sde1"})
    assert short.status_code == 400
    pasted = anon_client.post(
        "/guest/check", data={"resume_text": RESUME, "jd_text": "Must have Python and Go."}
    )
    assert pasted.status_code == 200
    assert anon_client.get("/guest/job-library").json()["companies"]
    sample = anon_client.get("/guest/sample-resume").json()
    assert "synthetic" in sample["text"]


def test_guest_checks_are_rate_limited(
    anon_client: TestClient, demo_on: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(deps.guest_limiter, "limit", 2)
    for _ in range(2):
        anon_client.post("/guest/check", data={"resume_text": RESUME, "role": "sde1"})
    blocked = anon_client.post("/guest/check", data={"resume_text": RESUME, "role": "sde1"})
    assert blocked.status_code == 429


# ---------- counting ----------


def test_visits_and_stats_count_real_usage_only(
    anon_client: TestClient, world: dict[str, Any]
) -> None:
    for vid in (VISITOR, "another-visitor-000000", "bad id!"):
        assert (
            anon_client.post("/visits", json={}, headers={"X-Visitor-Id": vid}).status_code == 204
        )
    anon_client.post(
        "/guest/check",
        data={"resume_text": RESUME, "role": "sde1"},
        headers={"X-Visitor-Id": "another-visitor-000000"},
    )
    stats = anon_client.get("/coordinator/stats", headers=world["real_coord"]).json()
    assert stats["unique_visitors"] == 2  # the malformed id is not counted
    assert stats["demo_visitors"] == 1  # VISITOR opened both demo roles
    assert stats["guest_visitors"] == 1 and stats["guest_checks"] == 1
    assert stats["student_accounts"] == 1  # the real student; 8 demo students left out
    assert stats["students_with_resume"] == 1
