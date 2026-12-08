"""POST /upload-analyze : analyse an uploaded PDF resume."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from starlette.concurrency import run_in_threadpool

from ai_engine.parser import ResumeParseError, extract_text
from backend.config import get_settings
from backend.deps import AnalysisUser
from backend.schemas import MAX_TEXT, MIN_TEXT, AnalyzeResponse, ErrorResponse
from backend.services.analyzer_service import get_full_analysis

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
    limit = get_settings().max_upload_bytes
    # Read one byte past the limit so we can detect oversized files without
    # loading an arbitrarily large upload into memory.
    file_bytes = await file.read(limit + 1)
    if len(file_bytes) > limit:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE,
            f"File is larger than {get_settings().max_upload_mb} MB.",
        )

    try:
        resume_text = await run_in_threadpool(extract_text, file_bytes)
    except ResumeParseError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc

    # Scoring and LLM calls are blocking, so run them off the event loop.
    return await run_in_threadpool(get_full_analysis, resume_text[:MAX_TEXT], jd_text)
