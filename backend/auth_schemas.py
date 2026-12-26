"""Request/response models for accounts and login."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from backend.security import Role

Branch = Literal["CSE", "IT", "ECE", "EE", "ME", "CE", "CHE", "PE", "Other"]
"""Fixed list so recruiters can filter eligibility by branch reliably."""


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class StudentSignup(_Strict):
    """Public sign-up is for students only; staff accounts are created by a coordinator."""

    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    branch: Branch
    batch_year: int = Field(ge=2000, le=2100, description="Graduation year")
    cgpa: float = Field(ge=0, le=10)
    roll_no: str | None = Field(default=None, max_length=30)


class StaffCreate(_Strict):
    """A coordinator creates recruiter or coordinator accounts."""

    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: Role
    company_id: str | None = Field(default=None, description="Required for recruiters")


class LoginRequest(_Strict):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserPublic(BaseModel):
    """Everything about a user that is safe to send to the browser (never the hash)."""

    id: str
    name: str
    email: str
    role: Role
    branch: Branch | None = None
    batch_year: int | None = None
    cgpa: float | None = None
    roll_no: str | None = None
    company_id: str | None = None
    created_at: datetime
    demo: bool = False  # a read-only demo account with sample data


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"  # noqa: S105 - OAuth2 token type name, not a secret
    expires_in: int = Field(description="Seconds until the token expires")
    user: UserPublic
