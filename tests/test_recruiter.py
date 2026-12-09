from typing import Any

import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from backend.repositories import resumes
from backend.services.eligibility import check_eligibility
from backend.services.ranking import eligibility_query
from tests.conftest import signup_student
from tests.test_placement import opening_payload

# Opening JD (tests.test_placement.JD) needs python, sql, docker; nice: kubernetes, redis.
STRONG = "Skills\nPython, SQL, Docker, Kubernetes, Redis\nProjects\n- Built Python APIs on Docker"
MEDIUM = "Skills\nPython, SQL\nProjects\n- Wrote SQL reports in Python"
WEAK = "Skills\nJava\nProjects\n- Android app in Java"


@pytest.fixture
def setup(anon_client: TestClient, staff_login: Any, db: Any) -> dict[str, Any]:
    """One company with an opening (CSE/IT, CGPA >= 7, 2027) and five students."""
    coord = staff_login("coordinator")
    company = anon_client.post("/companies", json={"name": "Acme"}, headers=coord).json()
    other = anon_client.post("/companies", json={"name": "Other"}, headers=coord).json()
    opening = anon_client.post(
        "/openings", json=opening_payload(company["id"]), headers=coord
    ).json()
    other_opening = anon_client.post(
        "/openings", json=opening_payload(other["id"], title="Elsewhere"), headers=coord
    ).json()

    students = [
        ("Rohan Mehta", "CSE", 8.1, 2027, STRONG, "R01"),
        ("Priya Shah", "IT", 9.0, 2027, MEDIUM, None),
        ("Aman Verma", "CSE", 7.5, 2027, WEAK, None),
        ("Low Cgpa", "CSE", 6.0, 2027, STRONG, None),  # not eligible: CGPA
        ("No Resume", "CSE", 8.0, 2027, None, None),  # eligible, but nothing to rank
        ("Next Batch", "CSE", 9.5, 2028, STRONG, None),  # not in the batch
    ]
    for i, (name, branch, cgpa, year, text, roll) in enumerate(students):
        extra = {"roll_no": roll} if roll else {}
        user = signup_student(
            anon_client,
            name=name,
            email=f"s{i}@example.edu",
            branch=branch,
            cgpa=cgpa,
            batch_year=year,
            **extra,
        )["user"]
        if text:
            resumes.save(db, ObjectId(user["id"]), "cv.pdf", text, 1)

    recruiter = staff_login("recruiter", company_id=ObjectId(company["id"]))
    return {
        "coord": coord,
        "recruiter": recruiter,
        "opening": opening["id"],
        "other_opening": other_opening["id"],
    }


def test_shortlist_counts_and_ranking(anon_client: TestClient, setup: dict[str, Any]) -> None:
    res = anon_client.get(
        f"/recruiter/openings/{setup['opening']}/shortlist", headers=setup["recruiter"]
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["batch_students"] == 5  # the 2028 student is not in this batch
    assert body["eligible"] == 4  # minus the CGPA 6.0 student
    assert body["ranked"] == 3  # minus the student without a resume
    assert [c["name"] for c in body["top"]] == ["Rohan Mehta", "Priya Shah", "Aman Verma"]
    assert [c["rank"] for c in body["top"]] == [1, 2, 3]
    assert sum(body["score_bins"]) == 3 and len(body["score_bins"]) == 10
    assert body["top"][0]["missing_skills"] == []
    assert body["top"][2]["missing_skills"][:3] == ["python", "sql", "docker"]


def test_ineligible_students_are_never_listed(
    anon_client: TestClient, setup: dict[str, Any]
) -> None:
    body = anon_client.get(
        f"/recruiter/openings/{setup['opening']}/shortlist?top=100", headers=setup["recruiter"]
    ).json()
    names = {c["name"] for c in body["top"]}
    assert names.isdisjoint({"Low Cgpa", "No Resume", "Next Batch"})


def test_top_n_and_search_with_rank(anon_client: TestClient, setup: dict[str, Any]) -> None:
    url = f"/recruiter/openings/{setup['opening']}/shortlist"
    body = anon_client.get(f"{url}?top=1&q=priya", headers=setup["recruiter"]).json()
    assert [c["name"] for c in body["top"]] == ["Rohan Mehta"]
    assert body["query"] == "priya"
    assert [(c["name"], c["rank"]) for c in body["matches"]] == [("Priya Shah", 2)]

    by_roll = anon_client.get(f"{url}?q=r01", headers=setup["recruiter"]).json()
    assert [c["name"] for c in by_roll["matches"]] == ["Rohan Mehta"]

    hidden = anon_client.get(f"{url}?q=low cgpa", headers=setup["recruiter"]).json()
    assert hidden["matches"] == []  # exists, but not eligible: not revealed


def test_recruiter_limited_to_own_company(anon_client: TestClient, setup: dict[str, Any]) -> None:
    res = anon_client.get(
        f"/recruiter/openings/{setup['other_opening']}/shortlist", headers=setup["recruiter"]
    )
    assert res.status_code == 404
    coord = anon_client.get(
        f"/recruiter/openings/{setup['other_opening']}/shortlist", headers=setup["coord"]
    )
    assert coord.status_code == 200  # coordinators see every opening


def test_students_cannot_use_recruiter_mode(client: TestClient, setup: dict[str, Any]) -> None:
    assert client.get(f"/recruiter/openings/{setup['opening']}/shortlist").status_code == 403


def test_candidate_questions(anon_client: TestClient, setup: dict[str, Any]) -> None:
    body = anon_client.get(
        f"/recruiter/openings/{setup['opening']}/shortlist", headers=setup["recruiter"]
    ).json()
    priya = body["top"][1]
    res = anon_client.post(
        f"/recruiter/openings/{setup['opening']}/candidates/{priya['student_id']}/questions",
        headers=setup["recruiter"],
    )
    assert res.status_code == 200, res.text
    out = res.json()
    assert out["name"] == "Priya Shah" and out["rank"] == 2
    assert out["questions"] and out["llm_used"] == "fake"


def test_questions_refused_for_ineligible_student(
    anon_client: TestClient, setup: dict[str, Any], db: Any
) -> None:
    low = db.users.find_one({"name": "Low Cgpa"})
    res = anon_client.post(
        f"/recruiter/openings/{setup['opening']}/candidates/{low['_id']}/questions",
        headers=setup["recruiter"],
    )
    assert res.status_code == 404


@pytest.mark.parametrize(
    ("student", "eligibility"),
    [
        (
            {"branch": "CSE", "cgpa": 8.0, "batch_year": 2027},
            {"branches": ["CSE"], "min_cgpa": 7, "batch_year": 2027},
        ),
        (
            {"branch": "ME", "cgpa": 8.0, "batch_year": 2027},
            {"branches": ["CSE"], "min_cgpa": 0, "batch_year": 2027},
        ),
        (
            {"branch": "ME", "cgpa": 6.9, "batch_year": 2027},
            {"branches": [], "min_cgpa": 7, "batch_year": 2027},
        ),
        (
            {"branch": "ECE", "cgpa": 9.0, "batch_year": 2028},
            {"branches": [], "min_cgpa": 0, "batch_year": 2027},
        ),
        (
            {"branch": "ECE", "cgpa": 7.0, "batch_year": 2027},
            {"branches": ["ECE"], "min_cgpa": 7, "batch_year": 2027},
        ),
    ],
)
def test_mongo_filter_agrees_with_python_check(
    db: Any, student: dict[str, Any], eligibility: dict[str, Any]
) -> None:
    """The recruiter query and the student-side eligibility check must never disagree."""
    db.users.insert_one({"role": "student", "name": "x", **student})
    found = db.users.count_documents(eligibility_query(eligibility)) == 1
    assert found == check_eligibility(student, eligibility)[0]
