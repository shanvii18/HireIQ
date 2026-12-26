"""Accounts: student sign-up, login, current user, staff accounts."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status

from backend.auth_schemas import (
    LoginRequest,
    StaffCreate,
    StudentSignup,
    TokenResponse,
    UserPublic,
)
from backend.config import get_settings
from backend.db import Doc
from backend.deps import DB, Coordinator, CurrentUser, Student, data_scope, limit_login
from backend.repositories import users
from backend.repositories.users import EmailTakenError, to_object_id
from backend.security import create_access_token, verify_password
from backend.storage import get_store

router = APIRouter(prefix="/auth", tags=["Auth"])

# Same message for "no such email" and "wrong password", so the login form
# cannot be used to discover which emails have accounts.
_BAD_LOGIN = HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password.")


def _token_response(user: Doc) -> TokenResponse:
    return TokenResponse(
        access_token=create_access_token(str(user["_id"]), user["role"]),
        expires_in=get_settings().jwt_expire_minutes * 60,
        user=users.to_public(user),
    )


@router.post("/signup", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def signup(data: StudentSignup, db: DB) -> TokenResponse:
    """Create a student account and sign in straight away."""
    try:
        user = users.create_student(db, data)
    except EmailTakenError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc
    return _token_response(user)


@router.post("/login", response_model=TokenResponse, dependencies=[Depends(limit_login)])
def login(data: LoginRequest, db: DB) -> TokenResponse:
    user = users.get_by_email(db, data.email)
    if user is None or not verify_password(data.password, user["password_hash"]):
        raise _BAD_LOGIN
    return _token_response(user)


@router.get("/me", response_model=UserPublic)
def me(user: CurrentUser) -> UserPublic:
    return users.to_public(user)


@router.post("/staff", response_model=UserPublic, status_code=status.HTTP_201_CREATED)
def create_staff(data: StaffCreate, db: DB, user: Coordinator) -> UserPublic:
    """Coordinator only: create a recruiter (linked to a company) or another coordinator."""
    if data.role == "student":
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Students sign up themselves.")
    company_oid = None
    if data.role == "recruiter":
        company_oid = to_object_id(data.company_id or "")
        found = company_oid and db.companies.find_one({"_id": company_oid, **data_scope(user)})
        if not found:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Pick a valid company.")
    try:
        user = users.create_staff(db, data, company_oid)
    except EmailTakenError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc
    return users.to_public(user)


@router.get("/staff", response_model=list[UserPublic])
def list_staff(db: DB, user: Coordinator) -> list[UserPublic]:
    return [users.to_public(u) for u in users.list_staff(db, data_scope(user))]


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
def delete_me(db: DB, user: Student) -> Response:
    """A student deletes their account: profile, resume text, stored PDF and analysis log.

    Staff accounts are removed by a coordinator instead (they belong to the college).
    """
    resume = db.resumes.find_one({"user_id": user["_id"]})
    store = get_store()
    if resume and resume.get("pdf_stored") and store is not None:
        store.delete(str(user["_id"]))
    db.resumes.delete_many({"user_id": user["_id"]})
    db.analyses.delete_many({"user_id": user["_id"]})
    db.users.delete_one({"_id": user["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
