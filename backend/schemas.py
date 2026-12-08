"""API request and response models (the public contract of the backend)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

MIN_TEXT = 10
MAX_TEXT = 20_000

QuestionType = Literal["Technical", "Project-based", "Skill-gap", "General"]


class AnalyzeRequest(BaseModel):
    """Body for POST /analyze/ (resume pasted as text)."""

    resume_text: str = Field(..., min_length=MIN_TEXT, max_length=MAX_TEXT)
    jd_text: str = Field(..., min_length=MIN_TEXT, max_length=MAX_TEXT)


class InterviewQuestion(BaseModel):
    """One generated interview question."""

    question: str
    type: QuestionType = "General"
    level: str | None = None


class AnalyzeResponse(BaseModel):
    """Result returned by both /analyze/ and /upload-analyze."""

    ats_score: float = Field(..., ge=0, le=100)
    cosine_score: float = Field(..., ge=0, le=100)
    skill_match_percent: float = Field(..., ge=0, le=100)
    matched_skills: list[str]
    missing_skills: list[str]
    summary: str = ""
    strengths: list[str] = []
    weaknesses: list[str] = []
    opportunities: list[str] = []
    threats: list[str] = []
    advice: str = ""
    questions: list[InterviewQuestion] = []
    llm_used: str


class ErrorResponse(BaseModel):
    """Shape of every error body (FastAPI's default)."""

    detail: str
