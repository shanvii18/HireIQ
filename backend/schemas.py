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


class CategoryCoverageOut(BaseModel):
    category: str
    required: int = Field(description="Skills of this category the JD asks for")
    matched: int = Field(description="Of those, how many the resume shows")
    on_resume: int = Field(description="Skills of this category on the resume overall")


class KeywordAuditOut(BaseModel):
    present: list[str]
    missing: list[str]
    coverage: int = Field(ge=0, le=100)


class HealthCheckOut(BaseModel):
    id: str
    label: str
    status: Literal["pass", "warn", "fail"]
    detail: str


class ResumeHealth(BaseModel):
    score: int = Field(ge=0, le=100, description="Share of checks passed (warn = half)")
    word_count: int
    page_count: int | None
    sections_found: list[str]
    sections_missing: list[str]
    bullet_count: int
    quantified_bullets: int
    action_verb_bullets: int
    checks: list[HealthCheckOut]


class DeepReport(BaseModel):
    """Deterministic extras: skill categories, ATS keywords, resume health."""

    categories: list[CategoryCoverageOut]
    keywords: KeywordAuditOut
    health: ResumeHealth
    resume_skills: list[str]


class AnalyzeResponse(BaseModel):
    """Result returned by both /analyze/ and /upload-analyze."""

    ats_score: float = Field(..., ge=0, le=100)
    cosine_score: float = Field(..., ge=0, le=100)
    skill_match_percent: float = Field(..., ge=0, le=100)
    matched_skills: list[str]
    missing_skills: list[str]
    inferred_skills: dict[str, list[str]] = Field(
        default_factory=dict,
        description="Matched skills shown through tools, with the evidence, e.g. machine learning <- scikit-learn",
    )
    summary: str = ""
    strengths: list[str] = []
    weaknesses: list[str] = []
    opportunities: list[str] = []
    threats: list[str] = []
    advice: str = ""
    questions: list[InterviewQuestion] = []
    llm_used: str
    report: DeepReport | None = None


class ErrorResponse(BaseModel):
    """Shape of every error body (FastAPI's default)."""

    detail: str
