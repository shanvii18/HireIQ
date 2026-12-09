from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
import pytest
from fastapi.testclient import TestClient

from backend import deps
from backend.ratelimit import RateLimiter
from backend.security import (
    TokenError,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from tests.conftest import STUDENT, bearer, signup_student

JD = "We need a Python engineer with NLP and deep learning experience."
RESUME = "Python developer with SQL and AWS experience building machine learning models."


# ---------- security primitives ----------


def test_password_hash_is_salted_and_verifies() -> None:
    h1, h2 = hash_password("s3cret-pass"), hash_password("s3cret-pass")
    assert h1 != h2  # random salt per hash
    assert h1.startswith("$argon2id$")
    assert verify_password("s3cret-pass", h1)
    assert not verify_password("wrong-pass", h1)
    assert not verify_password("s3cret-pass", "not-a-hash")


def test_token_round_trip_and_expiry() -> None:
    token = create_access_token("abc", "student")
    assert decode_access_token(token)["sub"] == "abc"
    old = create_access_token("abc", "student", now=datetime.now(UTC) - timedelta(days=2))
    with pytest.raises(TokenError):
        decode_access_token(old)


def test_token_with_other_key_or_alg_none_is_rejected() -> None:
    payload = {"sub": "abc", "role": "coordinator", "exp": datetime.now(UTC) + timedelta(hours=1)}
    forged = jwt.encode(payload, "attacker-key-" + "y" * 32, algorithm="HS256")
    with pytest.raises(TokenError):
        decode_access_token(forged)
    unsigned = jwt.encode(payload, key=None, algorithm="none")
    with pytest.raises(TokenError):
        decode_access_token(unsigned)


def test_rate_limiter_sliding_window() -> None:
    now = [0.0]
    limiter = RateLimiter(limit=2, window_seconds=10, clock=lambda: now[0])
    assert limiter.hit("u") == 0
    assert limiter.hit("u") == 0
    assert limiter.hit("u") == pytest.approx(10)  # third call blocked
    assert limiter.hit("other") == 0  # keys are independent
    now[0] = 10.5  # first event left the window
    assert limiter.hit("u") == 0


# ---------- sign-up and login ----------


def test_signup_returns_token_and_never_the_hash(anon_client: TestClient) -> None:
    body = signup_student(anon_client)
    assert body["token_type"] == "bearer"
    assert body["user"]["role"] == "student"
    assert body["user"]["email"] == STUDENT["email"]
    assert "password_hash" not in body["user"] and "password" not in body["user"]


def test_signup_duplicate_email_is_409_case_insensitive(anon_client: TestClient) -> None:
    signup_student(anon_client)
    res = anon_client.post("/auth/signup", json={**STUDENT, "email": STUDENT["email"].upper()})
    assert res.status_code == 409


@pytest.mark.parametrize(
    "bad",
    [
        {"password": "short"},
        {"cgpa": 11},
        {"branch": "Astrology"},
        {"email": "not-an-email"},
        {"role": "coordinator"},  # cannot self-assign a staff role
    ],
)
def test_signup_validation(anon_client: TestClient, bad: dict[str, Any]) -> None:
    assert anon_client.post("/auth/signup", json={**STUDENT, **bad}).status_code == 422


def test_login_and_me(anon_client: TestClient) -> None:
    signup_student(anon_client)
    res = anon_client.post(
        "/auth/login", json={"email": "ROHAN@example.edu", "password": STUDENT["password"]}
    )
    assert res.status_code == 200
    me = anon_client.get("/auth/me", headers=bearer(res.json()["access_token"]))
    assert me.json()["name"] == STUDENT["name"]


def test_wrong_password_and_unknown_email_look_the_same(anon_client: TestClient) -> None:
    signup_student(anon_client)
    wrong = anon_client.post(
        "/auth/login", json={"email": STUDENT["email"], "password": "nope1234"}
    )
    unknown = anon_client.post("/auth/login", json={"email": "x@y.edu", "password": "nope1234"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_login_is_rate_limited(anon_client: TestClient) -> None:
    for _ in range(10):
        anon_client.post("/auth/login", json={"email": "x@y.edu", "password": "nope1234"})
    res = anon_client.post("/auth/login", json={"email": "x@y.edu", "password": "nope1234"})
    assert res.status_code == 429
    assert "Retry-After" in res.headers


# ---------- protected routes ----------


@pytest.mark.parametrize(
    "headers", [{}, {"Authorization": "Bearer garbage"}, {"Authorization": "Basic abc"}]
)
def test_me_requires_valid_token(anon_client: TestClient, headers: dict[str, str]) -> None:
    assert anon_client.get("/auth/me", headers=headers).status_code == 401


def test_token_of_deleted_user_is_rejected(anon_client: TestClient, db: Any) -> None:
    token = signup_student(anon_client)["access_token"]
    db.users.delete_many({})
    assert anon_client.get("/auth/me", headers=bearer(token)).status_code == 401


def test_analysis_requires_login(anon_client: TestClient) -> None:
    res = anon_client.post("/analyze/", json={"resume_text": RESUME, "jd_text": JD})
    assert res.status_code == 401


def test_analysis_is_rate_limited_per_user(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(deps, "analysis_limiter", RateLimiter(limit=2, window_seconds=3600))
    for _ in range(2):
        assert client.post("/analyze/", json={"resume_text": RESUME, "jd_text": JD}).is_success
    res = client.post("/analyze/", json={"resume_text": RESUME, "jd_text": JD})
    assert res.status_code == 429


# ---------- staff accounts ----------


def test_coordinator_creates_recruiter_for_a_company(
    anon_client: TestClient, db: Any, staff_login: Any
) -> None:
    coord = staff_login("coordinator")
    company_id = str(db.companies.insert_one({"name": "Acme", "name_lower": "acme"}).inserted_id)
    new = {
        "name": "Riya Rao",
        "email": "riya@acme.com",
        "password": "recruit-123",
        "role": "recruiter",
        "company_id": company_id,
    }
    res = anon_client.post("/auth/staff", json=new, headers=coord)
    assert res.status_code == 201, res.text
    assert res.json()["company_id"] == company_id
    listed = anon_client.get("/auth/staff", headers=coord).json()
    assert {u["email"] for u in listed} == {"coordinator@example.edu", "riya@acme.com"}


def test_recruiter_needs_a_real_company(anon_client: TestClient, staff_login: Any) -> None:
    coord = staff_login("coordinator")
    new = {
        "name": "Riya Rao",
        "email": "riya@acme.com",
        "password": "recruit-123",
        "role": "recruiter",
        "company_id": "000000000000000000000000",
    }
    assert anon_client.post("/auth/staff", json=new, headers=coord).status_code == 422


def test_only_coordinators_create_staff(client: TestClient) -> None:
    new = {"name": "Evil", "email": "e@x.com", "password": "12345678", "role": "coordinator"}
    assert client.post("/auth/staff", json=new).status_code == 403


def test_missing_database_returns_503(monkeypatch: pytest.MonkeyPatch) -> None:
    from backend.db import get_db
    from backend.main import app

    app.dependency_overrides.pop(get_db, None)
    with TestClient(app) as c:
        res = c.post("/auth/signup", json=STUDENT)
    assert res.status_code == 503


def test_unreachable_database_returns_503(anon_client: TestClient, monkeypatch: Any) -> None:
    from pymongo.errors import ServerSelectionTimeoutError

    from backend.repositories import users

    def down(*_: Any, **__: Any) -> None:
        raise ServerSelectionTimeoutError("no servers")

    monkeypatch.setattr(users, "get_by_email", down)
    res = anon_client.post("/auth/login", json={"email": "a@b.edu", "password": "whatever-123"})
    assert res.status_code == 503 and res.headers["retry-after"] == "30"
