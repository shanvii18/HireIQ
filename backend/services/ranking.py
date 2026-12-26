"""Rank the eligible students of a batch against one opening (recruiter mode).

Privacy rule: only students who are eligible for the opening AND have a resume
on file are ever returned. Ineligible students are counted, never listed.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from pymongo.database import Database

from ai_engine.matching import MatchScores, compute_scores
from ai_engine.preprocessing import preprocess
from backend.db import Doc

# Histogram bins for the score distribution: 0-9, 10-19, ..., 90-100.
BIN_WIDTH = 10
BINS = 100 // BIN_WIDTH


@dataclass(frozen=True)
class Candidate:
    rank: int
    student: Doc
    resume: Doc
    scores: MatchScores


@dataclass(frozen=True)
class Ranking:
    batch_students: int
    eligible: int
    candidates: list[Candidate]  # eligible students with a resume, best first

    @property
    def score_bins(self) -> list[int]:
        """How many candidates fall in each 10-point score band (last band includes 100)."""
        counts = [0] * BINS
        for c in self.candidates:
            counts[min(int(c.scores.ats_score // BIN_WIDTH), BINS - 1)] += 1
        return counts


def eligibility_query(eligibility: dict[str, Any]) -> dict[str, Any]:
    """MongoDB filter for students who meet an opening's criteria.

    Mirrors services.eligibility.check_eligibility (tested to agree).
    """
    query: dict[str, Any] = {"role": "student"}
    if eligibility.get("batch_year"):
        query["batch_year"] = eligibility["batch_year"]
    if eligibility.get("branches"):
        query["branch"] = {"$in": list(eligibility["branches"])}
    if float(eligibility.get("min_cgpa") or 0) > 0:
        query["cgpa"] = {"$gte": float(eligibility["min_cgpa"])}
    return query


def required_weights(opening: Doc) -> dict[str, int]:
    """The skills stored on the opening when it was saved (decision 32)."""
    return {s["skill"]: int(s["weight"]) for s in opening.get("required_skills", [])}


def rank_opening(db: Database[Doc], opening: Doc) -> Ranking:
    """Score every eligible student with a resume; best ATS first, then CGPA, then name."""
    eligibility = opening.get("eligibility", {})
    batch = eligibility.get("batch_year")
    # A demo opening ranks only demo students, a real one only real students
    # (decision 68). The scoring itself is unchanged.
    scope: dict[str, Any] = {"demo": True} if opening.get("demo") else {"demo": {"$ne": True}}
    batch_students = db.users.count_documents(
        {"role": "student", **scope, **({"batch_year": batch} if batch else {})}
    )

    students = list(
        db.users.find({**eligibility_query(eligibility), **scope}, {"password_hash": 0})
    )
    by_id = {s["_id"]: s for s in students}
    resumes = list(db.resumes.find({"user_id": {"$in": list(by_id)}}))

    # The JD side is the same for every student: compute it once.
    required = required_weights(opening)
    processed_jd = preprocess(opening["jd_text"])

    scored = [
        (
            by_id[r["user_id"]],
            r,
            compute_scores(
                r["text"],
                opening["jd_text"],
                required=required,
                processed_jd=processed_jd,
                resume_skills=r.get("skills"),
            ),
        )
        for r in resumes
    ]
    scored.sort(
        key=lambda t: (-t[2].ats_score, -float(t[0].get("cgpa") or 0), t[0]["name"].lower())
    )
    return Ranking(
        batch_students=batch_students,
        eligible=len(students),
        candidates=[Candidate(i + 1, s, r, sc) for i, (s, r, sc) in enumerate(scored)],
    )


def search(ranking: Ranking, query: str) -> list[Candidate]:
    """Candidates whose name contains the query or whose roll number equals it (case-insensitive)."""
    q = query.strip().lower()
    if not q:
        return []
    return [
        c
        for c in ranking.candidates
        if q in c.student["name"].lower() or q == str(c.student.get("roll_no") or "").lower()
    ]
