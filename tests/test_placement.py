from typing import Any

import pytest
from fastapi.testclient import TestClient

JD = (
    "Backend Engineer. Requirements: must have strong Python and SQL. "
    "Experience with Docker is required.\nNice to have: Kubernetes, Redis."
)


def opening_payload(company_id: str, **overrides: Any) -> dict[str, Any]:
    return {
        "company_id": company_id,
        "title": "Backend Engineer",
        "employment_type": "Full-time",
        "location": "Bengaluru",
        "ctc_lpa": 18,
        "jd_text": JD,
        "eligibility": {"branches": ["CSE", "IT"], "min_cgpa": 7.0, "batch_year": 2027},
        **overrides,
    }


@pytest.fixture
def coord(staff_login: Any) -> dict[str, str]:
    return staff_login("coordinator")


@pytest.fixture
def company(anon_client: TestClient, coord: dict[str, str]) -> dict[str, Any]:
    res = anon_client.post(
        "/companies",
        json={"name": "Acme Labs", "industry": "Fintech", "website": "https://acme.example"},
        headers=coord,
    )
    assert res.status_code == 201, res.text
    body: dict[str, Any] = res.json()
    return body


@pytest.fixture
def opening(anon_client: TestClient, coord: dict[str, str], company: dict[str, Any]) -> Any:
    res = anon_client.post("/openings", json=opening_payload(company["id"]), headers=coord)
    assert res.status_code == 201, res.text
    return res.json()


def test_company_crud_and_duplicate_names(
    anon_client: TestClient, coord: dict[str, str], company: dict[str, Any]
) -> None:
    dup = anon_client.post("/companies", json={"name": "ACME LABS"}, headers=coord)
    assert dup.status_code == 409
    renamed = anon_client.patch(
        f"/companies/{company['id']}", json={"name": "Acme Corp"}, headers=coord
    )
    assert renamed.json()["name"] == "Acme Corp"
    assert anon_client.delete(f"/companies/{company['id']}", headers=coord).status_code == 204
    assert anon_client.get("/companies", headers=coord).json() == []


def test_opening_extracts_required_skills_with_must_have_weights(opening: Any) -> None:
    skills = {s["skill"]: s["weight"] for s in opening["required_skills"]}
    assert skills["python"] == 2 and skills["sql"] == 2 and skills["docker"] == 2
    assert skills["kubernetes"] == 1 and skills["redis"] == 1
    weights = [s["weight"] for s in opening["required_skills"]]
    assert weights == sorted(weights, reverse=True)  # must-haves first
    assert opening["status"] == "open" and opening["company_name"] == "Acme Labs"


def test_editing_jd_recomputes_skills_and_rename_propagates(
    anon_client: TestClient, coord: dict[str, str], company: dict[str, Any], opening: Any
) -> None:
    new_jd = "Data Analyst role. Must have Excel and Tableau skills for dashboards and reports."
    res = anon_client.patch(f"/openings/{opening['id']}", json={"jd_text": new_jd}, headers=coord)
    assert {s["skill"] for s in res.json()["required_skills"]} >= {"excel", "tableau"}
    anon_client.patch(f"/companies/{company['id']}", json={"name": "Acme Corp"}, headers=coord)
    got = anon_client.get(f"/openings/{opening['id']}", headers=coord).json()
    assert got["company_name"] == "Acme Corp"


def test_company_with_openings_cannot_be_deleted(
    anon_client: TestClient, coord: dict[str, str], company: dict[str, Any], opening: Any
) -> None:
    assert anon_client.delete(f"/companies/{company['id']}", headers=coord).status_code == 409


def test_students_see_only_open_openings(
    client: TestClient, anon_client: TestClient, coord: dict[str, str], opening: Any
) -> None:
    assert [o["id"] for o in client.get("/openings").json()] == [opening["id"]]
    anon_client.patch(f"/openings/{opening['id']}", json={"status": "closed"}, headers=coord)
    assert client.get("/openings").json() == []
    assert client.get(f"/openings/{opening['id']}").status_code == 404
    assert anon_client.get("/openings?status=closed", headers=coord).json()[0]["status"] == "closed"


def test_recruiter_sees_only_own_company(
    anon_client: TestClient,
    db: Any,
    coord: dict[str, str],
    company: dict[str, Any],
    opening: Any,
    staff_login: Any,
) -> None:
    other = anon_client.post("/companies", json={"name": "Globex"}, headers=coord).json()
    other_opening = anon_client.post(
        "/openings", json=opening_payload(other["id"], title="SRE"), headers=coord
    ).json()
    from bson import ObjectId

    rec = staff_login("recruiter", "r@acme.example", company_id=ObjectId(company["id"]))
    assert [o["id"] for o in anon_client.get("/openings", headers=rec).json()] == [opening["id"]]
    # Even asking for another company's openings returns only their own.
    listed = anon_client.get(f"/openings?company_id={other['id']}", headers=rec).json()
    assert [o["id"] for o in listed] == [opening["id"]]
    assert anon_client.get(f"/openings/{other_opening['id']}", headers=rec).status_code == 404


def test_recruiter_without_company_sees_nothing(
    anon_client: TestClient, opening: Any, staff_login: Any
) -> None:
    rec = staff_login("recruiter", "lost@x.example")
    assert anon_client.get("/openings", headers=rec).json() == []


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("post", "/companies"),
        ("post", "/openings"),
        ("patch", "/openings/000000000000000000000000"),
        ("delete", "/companies/000000000000000000000000"),
        ("get", "/coordinator/overview"),
    ],
)
def test_students_cannot_manage(client: TestClient, method: str, path: str) -> None:
    res = getattr(client, method)(path, **({"json": {}} if method in {"post", "patch"} else {}))
    assert res.status_code in {403, 422}
    if res.status_code == 422:  # body validation can run first; the role check still blocks
        assert getattr(client, method)(path, json=opening_payload("x")).status_code == 403


def test_validation(
    anon_client: TestClient, coord: dict[str, str], company: dict[str, Any]
) -> None:
    short_jd = opening_payload(company["id"], jd_text="too short")
    assert anon_client.post("/openings", json=short_jd, headers=coord).status_code == 422
    bad_branch = opening_payload(company["id"])
    bad_branch["eligibility"]["branches"] = ["Wizardry"]
    assert anon_client.post("/openings", json=bad_branch, headers=coord).status_code == 422
    ghost = opening_payload("000000000000000000000000")
    assert anon_client.post("/openings", json=ghost, headers=coord).status_code == 422
    assert anon_client.get("/openings/not-an-id", headers=coord).status_code == 404


def test_skill_preview_for_staff(anon_client: TestClient, coord: dict[str, str]) -> None:
    res = anon_client.post("/skills/preview", json={"jd_text": JD}, headers=coord)
    assert {"skill": "python", "weight": 2} in res.json()


def test_overview_counts(
    client: TestClient, anon_client: TestClient, coord: dict[str, str], opening: Any
) -> None:
    body = anon_client.get("/coordinator/overview", headers=coord).json()
    assert body["companies"] == 1 and body["open_openings"] == 1
    assert body["students"] == 1 and body["students_by_batch"] == {"2027": 1}
