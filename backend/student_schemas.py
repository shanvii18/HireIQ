"""Student-facing models: resume on file, comparisons, optimizer."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.placement_schemas import EmploymentType
from backend.schemas import MAX_TEXT, MIN_TEXT


class ResumeTextUpload(BaseModel):
    """A resume too big to upload whole: the browser reads the PDF and sends its text."""

    file_name: str = Field(min_length=1, max_length=200)
    text: str = Field(max_length=100_000)
    page_count: int = Field(ge=1, le=1000)


class ResumeMeta(BaseModel):
    """What we tell the student about the resume we hold (not the full text)."""

    file_name: str
    uploaded_at: datetime
    page_count: int
    word_count: int
    skills: list[str]
    health_score: int
    pdf_stored: bool = Field(description="True if the original PDF is kept in object storage")


class _In(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class JDRequest(_In):
    jd_text: str = Field(min_length=MIN_TEXT, max_length=MAX_TEXT)


class CompareRequest(_In):
    opening_ids: list[str] = Field(min_length=1, max_length=8)


class EligibilityResult(BaseModel):
    eligible: bool
    reasons: list[str] = Field(description="Why not, in plain words (empty if eligible)")


class OpeningFit(BaseModel):
    """One row of the company/role comparison (scores only, no LLM)."""

    opening_id: str
    company_name: str
    title: str
    employment_type: EmploymentType
    ctc_lpa: float | None
    eligibility: EligibilityResult
    ats_score: float
    skill_match_percent: float
    cosine_score: float
    matched_skills: list[str]
    missing_skills: list[str]
    inferred_skills: dict[str, list[str]] = Field(
        default_factory=dict,
        description="Matched skills shown through tools, with the evidence, e.g. machine learning <- scikit-learn",
    )


class OptimizeRequest(_In):
    jd_text: str | None = Field(default=None, min_length=MIN_TEXT, max_length=MAX_TEXT)
    opening_id: str | None = None


class RewriteOut(BaseModel):
    original: str
    improved: str
    reason: str
    new_skills: list[str] = Field(
        description="Skills the rewrite adds that your resume never mentions"
    )
    new_numbers: list[str] = Field(description="Numbers the rewrite adds that you never wrote")
    needs_review: bool


class OptimizeResponse(BaseModel):
    headline: str
    rewrites: list[RewriteOut]
    keywords_to_add: list[str]
    tips: list[str]
    dropped: int = Field(
        description="AI suggestions removed because they quoted text not in your resume"
    )
    llm_used: str


class ChatTurnIn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=4000)


class InterviewRequest(_In):
    """One mock-interview turn. Exactly one of jd_text / opening_id says which job."""

    jd_text: str | None = Field(default=None, min_length=MIN_TEXT, max_length=MAX_TEXT)
    opening_id: str | None = None
    history: list[ChatTurnIn] = Field(default_factory=list, max_length=60)
    message: str = Field(default="", max_length=4000, description="Empty = start the interview")


class InterviewResponse(BaseModel):
    reply: str
    status: Literal["ok", "blocked", "withheld", "unavailable"]
    reasons: list[str] = Field(description="Guardrail codes when blocked or withheld")


# ---------- Ask HireIQ (chat about resume fit) ----------


class AskTarget(_In):
    """What the last reply was about; the client sends it back so follow-ups keep it."""

    company: str | None = Field(default=None, max_length=100)
    role: str | None = Field(default=None, max_length=40)
    jd_text: str | None = Field(default=None, min_length=MIN_TEXT, max_length=MAX_TEXT)


class AskRequest(_In):
    message: str = Field(min_length=1, max_length=4000)
    history: list[ChatTurnIn] = Field(default_factory=list, max_length=60)
    target: AskTarget | None = None


class AskScores(BaseModel):
    ats_score: float
    skill_match_percent: float
    cosine_score: float
    matched_skills: list[str]
    missing_skills: list[str]
    inferred_skills: dict[str, list[str]]


class AskResponse(BaseModel):
    status: Literal["ok", "need_target", "blocked"]
    reply: str
    target: AskTarget | None
    label: str | None = Field(description='e.g. "Google · SDE-1 / Software Engineer (new grad)"')
    jd_text: str | None = Field(description="The JD the scores used (sample or pasted)")
    sample_jd: bool = Field(description="True if jd_text is HireIQ's sample, not a real posting")
    scores: AskScores | None
    shortlist_line: int
    suggestions: list[str] = Field(description="Short messages the student can tap to send")
    reasons: list[str] = Field(description="Guardrail codes when blocked")
    llm_used: str


class LibraryRole(BaseModel):
    key: str
    title: str


class LibraryCompany(BaseModel):
    name: str
    kind: str
    kind_label: str
    roles: list[LibraryRole]


class JobLibrary(BaseModel):
    companies: list[LibraryCompany]
    note: str = Field(description="Shown wherever a sample JD is used")
