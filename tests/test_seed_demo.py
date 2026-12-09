from typing import Any

from backend.services.ranking import rank_opening
from scripts.seed_demo import make_students, reset, seed


def test_demo_batch_is_deterministic_and_marked() -> None:
    a, b = make_students(10), make_students(10)
    assert a == b
    assert all(s.roll_no.startswith("DEMO-") for s in a)
    assert all("synthetic" in s.resume for s in a if s.resume)


def test_seed_then_reset_leaves_real_data_alone(db: Any) -> None:
    db.users.insert_one({"name": "Real Person", "role": "student", "email": "real@college.edu"})
    created = seed(db, "demo-pass-123", count=12)
    assert created["students"] == 12
    assert db.users.count_documents({"demo": True}) == 12 + 2  # students + recruiter + coordinator
    assert db.openings.count_documents({"demo": True}) == 4

    opening = db.openings.find_one({"title": "Backend Engineer (Python)"})
    ranking = rank_opening(db, opening)
    assert ranking.candidates and ranking.eligible >= len(ranking.candidates)

    seed(db, "demo-pass-123", count=12)  # re-running replaces, never duplicates
    assert db.users.count_documents({"demo": True}) == 14

    removed = reset(db)
    assert removed["users"] == 14
    assert db.users.count_documents({}) == 1  # the real student is untouched
    assert db.resumes.count_documents({}) == 0


def test_demo_names_are_unique() -> None:
    names = [s.name for s in make_students(40)]
    assert len(set(names)) == len(names)
