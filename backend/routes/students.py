"""Student mode: resume on file, compare with openings, full reports, optimizer."""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from starlette.concurrency import run_in_threadpool

from ai_engine.interview_chat import Turn, respond
from ai_engine.matching import compute_scores
from ai_engine.optimizer import validate_optimization
from backend.db import Doc
from backend.deps import DB, Student, limit_analyses, limit_chat
from backend.repositories import resumes
from backend.routes.placement import get_visible_opening
from backend.schemas import MAX_TEXT, AnalyzeResponse
from backend.services import analyzer_service, chat_service
from backend.services.analyzer_service import get_full_analysis
from backend.services.eligibility import check_eligibility
from backend.services.ranking import required_weights
from backend.storage import get_store
from backend.student_schemas import (
    CompareRequest,
    EligibilityResult,
    InterviewRequest,
    InterviewResponse,
    JDRequest,
    OpeningFit,
    OptimizeRequest,
    OptimizeResponse,
    ResumeMeta,
    ResumeTextUpload,
    RewriteOut,
)
from backend.uploads import read_pdf_with_bytes

router = APIRouter(prefix="/students/me", tags=["Student"])
logger = logging.getLogger(__name__)


def _resume_or_404(db: DB, user: Doc) -> Doc:
    doc = resumes.get(db, user["_id"])
    if doc is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Upload your resume first.")
    return doc


def _log_analysis(db: DB, user: Doc, kind: str, ats: float, opening_id: object = None) -> None:
    """Keep a small history row (no resume text) for counts and future trends."""
    db.analyses.insert_one(
        {
            "user_id": user["_id"],
            "kind": kind,
            "opening_id": opening_id,
            "ats_score": ats,
            "created_at": datetime.now(UTC),
        }
    )


# ---------- resume on file ----------


@router.put("/resume", response_model=ResumeMeta)
async def upload_resume(
    file: Annotated[UploadFile, File(description="Resume as a PDF")], db: DB, user: Student
) -> ResumeMeta:
    """Save (or replace) the student's resume text; also the PDF if storage is configured."""
    parsed, raw = await read_pdf_with_bytes(file)
    store = get_store()
    pdf_stored = False
    if store is not None:
        try:
            await run_in_threadpool(store.put, str(user["_id"]), raw)
            pdf_stored = True
        except Exception:  # storage down: keep the text, which is what scoring needs
            logger.exception("PDF upload to object storage failed")
    doc = await run_in_threadpool(
        resumes.save,
        db,
        user["_id"],
        file.filename or "resume.pdf",
        parsed.text[:MAX_TEXT],
        parsed.page_count,
        pdf_stored,
    )
    return resumes.meta(doc)


@router.put("/resume/text", response_model=ResumeMeta)
def upload_resume_text(data: ResumeTextUpload, db: DB, user: Student) -> ResumeMeta:
    """Save a resume from text the browser read out of a PDF too big to upload.

    Vercel caps a request at 4.5 MB, and scoring needs only the text. The original
    PDF is not kept in this case (pdf_stored is False).
    """
    text = data.text.strip()
    if not text:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "No text found in the PDF. Scanned image resumes are not supported yet.",
        )
    doc = resumes.save(db, user["_id"], data.file_name, text[:MAX_TEXT], data.page_count, False)
    return resumes.meta(doc)


@router.get("/resume", response_model=ResumeMeta)
def get_resume(db: DB, user: Student) -> ResumeMeta:
    return resumes.meta(_resume_or_404(db, user))


@router.delete("/resume", status_code=status.HTTP_204_NO_CONTENT)
def delete_resume(db: DB, user: Student) -> Response:
    """Students can remove their resume at any time; recruiters then no longer see it."""
    doc = resumes.get(db, user["_id"])
    store = get_store()
    if doc and doc.get("pdf_stored") and store is not None:
        store.delete(str(user["_id"]))
    resumes.delete(db, user["_id"])
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- analyses ----------


# Endpoints that call the LLM share the per-user analysis limit.
_limited = [Depends(limit_analyses)]


@router.post("/analyze", response_model=AnalyzeResponse, dependencies=_limited)
def analyze_jd(data: JDRequest, db: DB, user: Student) -> AnalyzeResponse:
    """Full report: stored resume vs any pasted JD."""
    resume = _resume_or_404(db, user)
    result = get_full_analysis(resume["text"], data.jd_text, resume["page_count"])
    _log_analysis(db, user, "jd", result.ats_score)
    return result


@router.post("/compare", response_model=list[OpeningFit])
def compare(data: CompareRequest, db: DB, user: Student) -> list[OpeningFit]:
    """Scores (no LLM) for up to 8 openings at once, best fit first."""
    resume = _resume_or_404(db, user)
    fits = []
    for opening_id in dict.fromkeys(data.opening_ids):  # de-duplicate, keep order
        op = get_visible_opening(db, user, opening_id)
        scores = compute_scores(
            resume["text"],
            op["jd_text"],
            required=required_weights(op),  # same skill list recruiters rank on
            resume_skills=resume.get("skills"),
        )
        eligible, reasons = check_eligibility(user, op["eligibility"])
        fits.append(
            OpeningFit(
                opening_id=str(op["_id"]),
                company_name=op["company_name"],
                title=op["title"],
                employment_type=op["employment_type"],
                ctc_lpa=op.get("ctc_lpa"),
                eligibility=EligibilityResult(eligible=eligible, reasons=reasons),
                ats_score=scores.ats_score,
                skill_match_percent=scores.skill_match_percent,
                cosine_score=scores.cosine_score,
                matched_skills=scores.matched_skills,
                missing_skills=scores.missing_skills,
                inferred_skills=scores.inferred_skills,
            )
        )
    return sorted(fits, key=lambda f: -f.ats_score)


@router.post("/openings/{opening_id}/report", response_model=AnalyzeResponse, dependencies=_limited)
def opening_report(opening_id: str, db: DB, user: Student) -> AnalyzeResponse:
    """Full report (with AI insights) for the stored resume vs one campus opening."""
    op = get_visible_opening(db, user, opening_id)
    resume = _resume_or_404(db, user)
    result = get_full_analysis(resume["text"], op["jd_text"], resume["page_count"])
    _log_analysis(db, user, "opening", result.ats_score, op["_id"])
    return result


@router.post("/optimize", response_model=OptimizeResponse, dependencies=_limited)
def optimize(data: OptimizeRequest, db: DB, user: Student) -> OptimizeResponse:
    """AI rewrite suggestions for the stored resume, checked against what it really says."""
    if bool(data.jd_text) == bool(data.opening_id):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Send either jd_text or opening_id."
        )
    jd = data.jd_text or get_visible_opening(db, user, data.opening_id or "")["jd_text"]
    resume = _resume_or_404(db, user)
    missing = compute_scores(resume["text"], jd).missing_skills
    llm = analyzer_service.get_router().generate_optimization(resume["text"], jd, missing)
    checked = validate_optimization(llm.data, resume["text"])
    return OptimizeResponse(
        headline=checked.headline,
        rewrites=[
            RewriteOut(
                original=r.original,
                improved=r.improved,
                reason=r.reason,
                new_skills=r.new_skills,
                new_numbers=r.new_numbers,
                needs_review=r.needs_review,
            )
            for r in checked.rewrites
        ],
        keywords_to_add=checked.keywords_to_add,
        tips=checked.tips,
        dropped=checked.dropped,
        llm_used=llm.provider,
    )


@router.post("/interview", response_model=InterviewResponse, dependencies=[Depends(limit_chat)])
def interview(data: InterviewRequest, db: DB, user: Student) -> InterviewResponse:
    """One turn of the guarded mock interview (LangChain). History comes from the client."""
    if bool(data.jd_text) == bool(data.opening_id):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Send either jd_text or opening_id."
        )
    jd = data.jd_text or get_visible_opening(db, user, data.opening_id or "")["jd_text"]
    resume = _resume_or_404(db, user)
    out = respond(
        chat_service.get_chat_model(),
        resume["text"],
        jd,
        [Turn(t.role, t.content) for t in data.history],
        data.message,
    )
    return InterviewResponse(reply=out.reply, status=out.status, reasons=out.reasons)
