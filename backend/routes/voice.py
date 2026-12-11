"""Spoken mock interview: questions, speech-to-text per answer, and the final report.

The browser speaks each question, records the answer and sends the audio here.
The audio is transcribed and dropped: it is never written to the database or to
storage. Only the student sees the report; recruiters never do.
"""

from __future__ import annotations

import logging
from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from starlette.concurrency import run_in_threadpool

from ai_engine.matching import compute_scores
from ai_engine.prompts import build_voice_questions_prompt
from ai_engine.speech_metrics import delivery_metrics
from ai_engine.transcribe import TranscriptionError, transcribe
from ai_engine.voice_report import pick_questions, review_answers
from backend.db import Doc
from backend.deps import DB, Student, limit_analyses, limit_chat
from backend.repositories import resumes
from backend.routes.placement import get_visible_opening
from backend.services import analyzer_service
from backend.services.analyzer_service import normalize_questions
from backend.voice_schemas import (
    AnswerReviewOut,
    DeliveryMetricsModel,
    OverallOut,
    TranscriptionResponse,
    VoiceAnswerOut,
    VoiceQuestion,
    VoiceQuestionsRequest,
    VoiceQuestionsResponse,
    VoiceReportRequest,
    VoiceReportResponse,
    VoiceTarget,
)

router = APIRouter(prefix="/students/me/voice-interview", tags=["Voice interview"])
logger = logging.getLogger(__name__)

# Under Vercel's 4.5 MB request cap; about 15 minutes of speech at the browser's 32 kbps.
MAX_AUDIO_BYTES = 4 * 1024 * 1024
AUDIO_TYPES = ("audio/", "video/webm", "video/mp4", "application/octet-stream")

# Used when the AI cannot write questions, so the interview still starts.
FALLBACK_QUESTIONS: list[tuple[str, str]] = [
    ("Tell me about yourself and why this role interests you.", "General"),
    (
        "Walk me through the project on your resume you are proudest of. What was your part?",
        "Project-based",
    ),
    ("Describe a time something went wrong in a project. What did you do?", "General"),
    (
        "Which skill from this job description are you strongest in, and how have you used it?",
        "Technical",
    ),
    (
        "Which skill in this job would you need to learn, and how would you go about it?",
        "Skill-gap",
    ),
    (
        "Tell me about a time you worked in a team with a disagreement. How was it resolved?",
        "General",
    ),
    ("What is a technical decision you made that you would change today, and why?", "Technical"),
    ("Where do you want to grow in the next two years?", "General"),
]


def _job_and_resume(db: DB, user: Doc, target: VoiceTarget) -> tuple[str, str]:
    if bool(target.jd_text) == bool(target.opening_id):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Send either jd_text or opening_id."
        )
    jd = target.jd_text or get_visible_opening(db, user, target.opening_id or "")["jd_text"]
    resume = resumes.get(db, user["_id"])
    if resume is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Save your resume first.")
    return jd, resume["text"]


@router.post(
    "/questions", response_model=VoiceQuestionsResponse, dependencies=[Depends(limit_analyses)]
)
def questions(data: VoiceQuestionsRequest, db: DB, user: Student) -> VoiceQuestionsResponse:
    """Questions for this resume and job, varied by type. Falls back to a built-in set."""
    jd, resume = _job_and_resume(db, user, data)
    missing = compute_scores(resume, jd).missing_skills
    prompt = build_voice_questions_prompt(resume, jd, missing, data.count + 2)
    llm = analyzer_service.get_router().complete_json(prompt, temperature=0.5)
    generated = [(q.question, q.type) for q in normalize_questions(llm.data if llm else {})]
    picked = pick_questions(generated, data.count)
    provider = llm.provider if llm else "none"
    if len(picked) < data.count:  # top up so the interview always has enough questions
        have = {q for q, _ in picked}
        picked += [q for q in FALLBACK_QUESTIONS if q[0] not in have][: data.count - len(picked)]
        provider = provider if generated else "none"
    return VoiceQuestionsResponse(
        questions=[VoiceQuestion(question=q, type=t) for q, t in picked],  # type: ignore[arg-type]
        llm_used=provider,
    )


@router.post(
    "/transcribe", response_model=TranscriptionResponse, dependencies=[Depends(limit_chat)]
)
async def transcribe_answer(
    audio: Annotated[UploadFile, File(description="One recorded answer (webm, mp4, ogg or wav)")],
    _: Student,
) -> TranscriptionResponse:
    """Speech to text for one answer, plus delivery signals. The audio is not kept."""
    if audio.content_type and not audio.content_type.startswith(AUDIO_TYPES):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Please send an audio recording.")
    data = await audio.read(MAX_AUDIO_BYTES + 1)
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE,
            "That answer is too long. Please keep it under 10 minutes.",
        )
    if not data:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, "The recording was empty. Please try again."
        )
    try:
        result = await run_in_threadpool(transcribe, data, audio.filename or "answer.webm")
    except TranscriptionError as exc:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "We couldn't process that recording just now. Please record the answer again.",
        ) from exc
    metrics = delivery_metrics(result.text, result.words, result.duration_seconds)
    return TranscriptionResponse(
        transcript=result.text, metrics=DeliveryMetricsModel(**asdict(metrics))
    )


@router.post("/report", response_model=VoiceReportResponse, dependencies=[Depends(limit_analyses)])
def report(data: VoiceReportRequest, db: DB, user: Student) -> VoiceReportResponse:
    """AI review of every answer's content, next to its delivery numbers."""
    jd, resume = _job_and_resume(db, user, data)
    review = review_answers(
        analyzer_service.get_router(),
        resume,
        jd,
        [(a.question, a.transcript) for a in data.answers],
    )
    return VoiceReportResponse(
        answers=[
            VoiceAnswerOut(
                question=a.question,
                transcript=a.transcript,
                metrics=a.metrics,
                voice=a.voice,
                body=a.body,
                review=AnswerReviewOut(**asdict(r)),
            )
            for a, r in zip(data.answers, review.answers, strict=True)
        ],
        overall=OverallOut(**asdict(review.overall)),
        llm_used=review.provider,
    )
