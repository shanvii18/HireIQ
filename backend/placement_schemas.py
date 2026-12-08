"""Companies visiting campus and the job openings they bring."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl

from backend.auth_schemas import Branch

EmploymentType = Literal["Full-time", "Internship", "Internship + PPO"]
OpeningStatus = Literal["open", "closed"]


class _In(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CompanyIn(_In):
    name: str = Field(min_length=2, max_length=80)
    industry: str = Field(default="", max_length=60)
    website: HttpUrl | None = None
    description: str = Field(default="", max_length=1000)


class CompanyPatch(_In):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    industry: str | None = Field(default=None, max_length=60)
    website: HttpUrl | None = None
    description: str | None = Field(default=None, max_length=1000)


class CompanyOut(BaseModel):
    id: str
    name: str
    industry: str
    website: str | None
    description: str
    open_openings: int = 0
    created_at: datetime


class Eligibility(_In):
    """Who may apply. Empty `branches` means every branch."""

    branches: list[Branch] = Field(default_factory=list)
    min_cgpa: float = Field(default=0, ge=0, le=10)
    batch_year: int = Field(ge=2000, le=2100)


class OpeningIn(_In):
    company_id: str
    title: str = Field(min_length=2, max_length=100)
    employment_type: EmploymentType = "Full-time"
    location: str = Field(default="", max_length=80)
    ctc_lpa: float | None = Field(
        default=None, ge=0, le=500, description="Package in lakh per annum"
    )
    jd_text: str = Field(min_length=50, max_length=20000)
    eligibility: Eligibility


class OpeningPatch(_In):
    title: str | None = Field(default=None, min_length=2, max_length=100)
    employment_type: EmploymentType | None = None
    location: str | None = Field(default=None, max_length=80)
    ctc_lpa: float | None = Field(default=None, ge=0, le=500)
    jd_text: str | None = Field(default=None, min_length=50, max_length=20000)
    eligibility: Eligibility | None = None
    status: OpeningStatus | None = None


class RequiredSkill(BaseModel):
    skill: str
    weight: int = Field(description="2 = must-have, 1 = normal")


class OpeningOut(BaseModel):
    id: str
    company_id: str
    company_name: str
    title: str
    employment_type: EmploymentType
    location: str
    ctc_lpa: float | None
    jd_text: str
    eligibility: Eligibility
    required_skills: list[RequiredSkill]
    status: OpeningStatus
    created_at: datetime
    updated_at: datetime


class SkillPreviewIn(_In):
    jd_text: str = Field(min_length=10, max_length=20000)


class Overview(BaseModel):
    """Live counts for the coordinator dashboard (all read from the database)."""

    companies: int
    open_openings: int
    closed_openings: int
    students: int
    students_with_resume: int
    recruiters: int
    students_by_batch: dict[str, int]
