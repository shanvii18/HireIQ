"""Models for the spoken mock interview (questions, transcription, report)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from backend.schemas import MAX_TEXT, MIN_TEXT, QuestionType
from backend.student_schemas import _In

MAX_VOICE_ANSWERS = 8


class VoiceTarget(_In):
    """Which job the interview is for: exactly one of jd_text / opening_id."""

    jd_text: str | None = Field(default=None, min_length=MIN_TEXT, max_length=MAX_TEXT)
    opening_id: str | None = None


class VoiceQuestionsRequest(VoiceTarget):
    count: int = Field(default=5, ge=1, le=MAX_VOICE_ANSWERS)


class VoiceQuestion(BaseModel):
    question: str
    type: QuestionType = "General"


class VoiceQuestionsResponse(BaseModel):
    questions: list[VoiceQuestion]
    llm_used: str = Field(description="Provider that wrote the questions, or 'none' (built-in set)")


class DeliveryMetricsModel(BaseModel):
    """Observable facts about one recording (see ai_engine/speech_metrics.py)."""

    duration_seconds: float = Field(ge=0, le=3600)
    word_count: int = Field(ge=0, le=20_000)
    words_per_minute: float = Field(ge=0, le=1000)
    fillers: dict[str, int] = Field(default_factory=dict)
    filler_count: int = Field(default=0, ge=0)
    long_pauses: int = Field(default=0, ge=0)
    longest_pause_seconds: float = Field(default=0, ge=0)
    repetitions: list[str] = Field(default_factory=list, max_length=200)
    hedges: dict[str, int] = Field(default_factory=dict)
    buzzwords: dict[str, int] = Field(default_factory=dict)


class VoiceFeatures(BaseModel):
    """Measured in the browser from the raw audio (lib/audioFeatures.ts)."""

    pitch_variation_semitones: float | None = Field(default=None, ge=0, le=48)
    volume_variation_db: float | None = Field(default=None, ge=0, le=120)
    voiced_ratio: float | None = Field(default=None, ge=0, le=1)
    level_db: float | None = Field(default=None, ge=-160, le=0)


class TranscriptionResponse(BaseModel):
    transcript: str
    metrics: DeliveryMetricsModel


class VoiceAnswerIn(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    transcript: str = Field(default="", max_length=8000)
    metrics: DeliveryMetricsModel
    voice: VoiceFeatures | None = None


class VoiceReportRequest(VoiceTarget):
    answers: list[VoiceAnswerIn] = Field(min_length=1, max_length=MAX_VOICE_ANSWERS)


class AnswerReviewOut(BaseModel):
    content_score: int | None = Field(description="1-5 from the AI review; null if unavailable")
    verdict: str
    strengths: list[str]
    improvements: list[str]
    tone: Literal["assured", "neutral", "hesitant", "negative"] | None
    tone_evidence: str
    better_answer: str
    screened_out: bool


class VoiceAnswerOut(BaseModel):
    question: str
    transcript: str
    metrics: DeliveryMetricsModel
    voice: VoiceFeatures | None
    review: AnswerReviewOut


class OverallOut(BaseModel):
    summary: str
    strengths: list[str]
    focus_next: list[str]


class VoiceReportResponse(BaseModel):
    answers: list[VoiceAnswerOut]
    overall: OverallOut
    llm_used: str
