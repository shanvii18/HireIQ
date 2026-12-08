"""POST /analyze/ : analyse a resume pasted as text."""

from __future__ import annotations

import logging

from fastapi import APIRouter

from backend.deps import AnalysisUser
from backend.schemas import AnalyzeRequest, AnalyzeResponse, ErrorResponse
from backend.services.analyzer_service import get_full_analysis

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/analyze", tags=["Analysis"])


@router.post(
    "/",
    response_model=AnalyzeResponse,
    responses={
        401: {"model": ErrorResponse},
        422: {"description": "Invalid input"},
        429: {"model": ErrorResponse, "description": "Rate limit"},
        500: {"model": ErrorResponse},
    },
)
def analyze(data: AnalyzeRequest, _: AnalysisUser) -> AnalyzeResponse:
    """Score a resume against a job description and generate AI insights.

    Declared with ``def`` (not ``async def``) on purpose: FastAPI runs it in a
    worker thread, so the slow blocking LLM calls do not freeze the event loop.
    """
    return get_full_analysis(data.resume_text, data.jd_text)
