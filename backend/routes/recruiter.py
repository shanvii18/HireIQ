"""Recruiter mode: eligible count, top-N ranking, candidate search, personalised questions.

Coordinators may use it for any opening; recruiters only for their company's
openings (enforced by get_visible_opening).
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status

from backend.db import Doc
from backend.deps import DB, Staff, limit_analyses
from backend.recruiter_schemas import (
    CandidateOut,
    CandidateQuestions,
    OpeningBrief,
    ResumeLink,
    Shortlist,
)
from backend.routes.placement import get_visible_opening
from backend.services import analyzer_service
from backend.services.analyzer_service import normalize_questions
from backend.services.ranking import Candidate, rank_opening, search
from backend.storage import URL_TTL_SECONDS, get_store

router = APIRouter(prefix="/recruiter", tags=["Recruiter"])

MAX_TOP = 100


def _out(c: Candidate) -> CandidateOut:
    s, sc = c.student, c.scores
    return CandidateOut(
        rank=c.rank,
        student_id=str(s["_id"]),
        name=s["name"],
        branch=s.get("branch", ""),
        batch_year=int(s.get("batch_year") or 0),
        cgpa=float(s.get("cgpa") or 0),
        roll_no=s.get("roll_no"),
        ats_score=sc.ats_score,
        skill_match_percent=sc.skill_match_percent,
        cosine_score=sc.cosine_score,
        matched_skills=sc.matched_skills,
        missing_skills=sc.missing_skills,
        inferred_skills=sc.inferred_skills,
        resume_health=int(c.resume.get("health_score") or 0),
        has_pdf=bool(c.resume.get("pdf_stored")) and get_store() is not None,
    )


@router.get("/openings/{opening_id}/shortlist", response_model=Shortlist)
def shortlist(
    opening_id: str,
    db: DB,
    user: Staff,
    top: Annotated[int, Query(ge=1, le=MAX_TOP)] = 10,
    q: Annotated[str | None, Query(max_length=80)] = None,
) -> Shortlist:
    """Counts, the top-N eligible candidates and, with `q`, where matching students rank."""
    op = get_visible_opening(db, user, opening_id)
    ranking = rank_opening(db, op)
    return Shortlist(
        opening=OpeningBrief(
            id=str(op["_id"]),
            title=op["title"],
            company_name=op["company_name"],
            required_skills=[s["skill"] for s in op.get("required_skills", [])],
        ),
        batch_students=ranking.batch_students,
        eligible=ranking.eligible,
        ranked=len(ranking.candidates),
        score_bins=ranking.score_bins,
        top=[_out(c) for c in ranking.candidates[:top]],
        query=q.strip() if q and q.strip() else None,
        matches=[_out(c) for c in search(ranking, q or "")][:20],
    )


def _candidate_or_404(db: DB, user: Doc, opening_id: str, student_id: str) -> tuple[Doc, Candidate]:
    """The opening and this student's ranked entry; 404 unless eligible with a resume."""
    op = get_visible_opening(db, user, opening_id)
    found = next(
        (c for c in rank_opening(db, op).candidates if str(c.student["_id"]) == student_id), None
    )
    if found is None:  # not eligible, no resume, or no such student: same answer
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Candidate not found for this opening.")
    return op, found


@router.get("/openings/{opening_id}/candidates/{student_id}/resume", response_model=ResumeLink)
def candidate_resume(opening_id: str, student_id: str, db: DB, user: Staff) -> ResumeLink:
    """A 5-minute signed link to an eligible candidate's original PDF."""
    _, found = _candidate_or_404(db, user, opening_id, student_id)
    store = get_store()
    if store is None or not found.resume.get("pdf_stored"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No PDF stored for this candidate.")
    return ResumeLink(url=store.signed_url(student_id), expires_in=URL_TTL_SECONDS)


@router.post(
    "/openings/{opening_id}/candidates/{student_id}/questions",
    response_model=CandidateQuestions,
    dependencies=[Depends(limit_analyses)],
)
def candidate_questions(
    opening_id: str, student_id: str, db: DB, user: Staff
) -> CandidateQuestions:
    """Interview questions written for this candidate's resume and this role's gaps."""
    op, found = _candidate_or_404(db, user, opening_id, student_id)
    llm = analyzer_service.get_router().generate_questions(
        found.resume["text"], op["jd_text"], found.scores.missing_skills
    )
    return CandidateQuestions(
        student_id=student_id,
        name=found.student["name"],
        rank=found.rank,
        questions=normalize_questions(llm.data),
        llm_used=llm.provider,
    )
