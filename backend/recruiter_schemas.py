"""Request/response models for recruiter mode."""

from __future__ import annotations

from pydantic import BaseModel, Field

from backend.schemas import InterviewQuestion


class CandidateOut(BaseModel):
    rank: int = Field(description="1 = best fit among eligible students with a resume")
    student_id: str
    name: str
    branch: str
    batch_year: int
    cgpa: float
    roll_no: str | None
    ats_score: float
    skill_match_percent: float
    cosine_score: float
    matched_skills: list[str]
    missing_skills: list[str]
    inferred_skills: dict[str, list[str]] = Field(
        default_factory=dict,
        description="Matched skills shown through tools, with the evidence, e.g. machine learning <- scikit-learn",
    )
    resume_health: int
    has_pdf: bool = Field(description="Original PDF available via the resume link endpoint")


class OpeningBrief(BaseModel):
    id: str
    title: str
    company_name: str
    required_skills: list[str]


class Shortlist(BaseModel):
    opening: OpeningBrief
    batch_students: int = Field(description="All students in the opening's batch")
    eligible: int = Field(description="Students who meet branch, CGPA and batch criteria")
    ranked: int = Field(description="Eligible students with a resume on file (the ranked pool)")
    score_bins: list[int] = Field(description="Ranked pool per 10-point ATS band, 0-9 ... 90-100")
    top: list[CandidateOut]
    query: str | None = None
    matches: list[CandidateOut] = Field(
        default_factory=list, description="Search hits, with their rank"
    )


class ResumeLink(BaseModel):
    url: str
    expires_in: int = Field(description="Seconds the signed link stays valid")


class CandidateQuestions(BaseModel):
    student_id: str
    name: str
    rank: int
    questions: list[InterviewQuestion]
    llm_used: str
