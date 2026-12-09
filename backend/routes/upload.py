"""POST /upload-analyze : analyse an uploaded PDF resume against pasted JD text.

One-off analysis: the resume is processed in memory and not stored. Students
who want comparisons against campus openings save a resume via /students/me/resume.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, File, Form, UploadFile
from starlette.concurrency import run_in_threadpool

from backend.deps import AnalysisUser
from backend.schemas import MAX_TEXT, MIN_TEXT, AnalyzeResponse, ErrorResponse
from backend.services.analyzer_service import get_full_analysis
from backend.uploads import read_pdf

router = APIRouter(tags=["Upload"])


@router.post(
    "/upload-analyze",
    response_model=AnalyzeResponse,
    responses={
        400: {"model": ErrorResponse, "description": "Unreadable or non-PDF file"},
        401: {"model": ErrorResponse},
        413: {"model": ErrorResponse, "description": "File too large"},
        429: {"model": ErrorResponse, "description": "Rate limit"},
    },
)
async def upload_analyze(
    file: Annotated[UploadFile, File(description="Resume as a PDF")],
    jd_text: Annotated[str, Form(min_length=MIN_TEXT, max_length=MAX_TEXT)],
    _: AnalysisUser,
) -> AnalyzeResponse:
    """Extract text from the PDF, then run the same analysis as /analyze/."""
    parsed = await read_pdf(file)
    # Scoring and LLM calls are blocking, so run them off the event loop.
    return await run_in_threadpool(
        get_full_analysis, parsed.text[:MAX_TEXT], jd_text, parsed.page_count
    )
