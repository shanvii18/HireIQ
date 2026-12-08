"""Companies, openings and the coordinator overview.

Who sees what:
- coordinator: everything, and is the only role that can change anything
- recruiter: their own company's openings (open or closed)
- student: open openings only
"""

from __future__ import annotations

from collections import Counter
from typing import Annotated, Literal

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Query, Response, status

from backend.db import Doc
from backend.deps import DB, Coordinator, CurrentUser, Staff
from backend.placement_schemas import (
    CompanyIn,
    CompanyOut,
    CompanyPatch,
    OpeningIn,
    OpeningOut,
    OpeningPatch,
    Overview,
    RequiredSkill,
    SkillPreviewIn,
)
from backend.repositories import placement as repo
from backend.repositories.users import to_object_id

router = APIRouter(tags=["Placement"])


def _oid(value: str, what: str) -> ObjectId:
    oid = to_object_id(value)
    if oid is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"{what} not found.")
    return oid


def _can_see(user: Doc, opening: Doc) -> bool:
    if user["role"] == "coordinator":
        return True
    if user["role"] == "recruiter":
        return bool(opening["company_id"] == user.get("company_id"))
    return bool(opening["status"] == "open")


def get_visible_opening(db: DB, user: Doc, opening_id: str) -> Doc:
    """Load an opening the user may see, else 404 (not 403: don't reveal it exists)."""
    opening = db.openings.find_one({"_id": _oid(opening_id, "Opening")})
    if opening is None or not _can_see(user, opening):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Opening not found.")
    return opening


# ---------- companies ----------


@router.get("/companies", response_model=list[CompanyOut])
def list_companies(db: DB, _: CurrentUser) -> list[CompanyOut]:
    return repo.list_companies(db)


@router.post("/companies", response_model=CompanyOut, status_code=status.HTTP_201_CREATED)
def create_company(data: CompanyIn, db: DB, user: Coordinator) -> CompanyOut:
    try:
        return repo.company_out(repo.create_company(db, data, user["_id"]))
    except repo.CompanyNameTakenError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc


@router.patch("/companies/{company_id}", response_model=CompanyOut)
def update_company(company_id: str, data: CompanyPatch, db: DB, _: Coordinator) -> CompanyOut:
    try:
        doc = repo.update_company(db, _oid(company_id, "Company"), data)
    except repo.CompanyNameTakenError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc
    if doc is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Company not found.")
    return repo.company_out(doc)


@router.delete("/companies/{company_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_company(company_id: str, db: DB, _: Coordinator) -> Response:
    try:
        deleted = repo.delete_company(db, _oid(company_id, "Company"))
    except repo.CompanyInUseError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc
    if not deleted:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Company not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- openings ----------


@router.get("/openings", response_model=list[OpeningOut])
def list_openings(
    db: DB,
    user: CurrentUser,
    company_id: Annotated[str | None, Query()] = None,
    status_filter: Annotated[Literal["open", "closed"] | None, Query(alias="status")] = None,
) -> list[OpeningOut]:
    company_oid = _oid(company_id, "Company") if company_id else None
    if user["role"] == "recruiter":
        company_oid = user.get("company_id")
        if company_oid is None:  # never list every company's openings by accident
            return []
    if user["role"] == "student":
        status_filter = "open"
    docs = repo.list_openings(db, company_id=company_oid, status=status_filter)
    return [repo.opening_out(d) for d in docs]


@router.get("/openings/{opening_id}", response_model=OpeningOut)
def get_opening(opening_id: str, db: DB, user: CurrentUser) -> OpeningOut:
    return repo.opening_out(get_visible_opening(db, user, opening_id))


@router.post("/openings", response_model=OpeningOut, status_code=status.HTTP_201_CREATED)
def create_opening(data: OpeningIn, db: DB, user: Coordinator) -> OpeningOut:
    company = db.companies.find_one({"_id": _oid(data.company_id, "Company")})
    if company is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Pick a valid company.")
    return repo.opening_out(repo.create_opening(db, data, company, user["_id"]))


@router.patch("/openings/{opening_id}", response_model=OpeningOut)
def update_opening(opening_id: str, data: OpeningPatch, db: DB, _: Coordinator) -> OpeningOut:
    doc = repo.update_opening(db, _oid(opening_id, "Opening"), data)
    if doc is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Opening not found.")
    return repo.opening_out(doc)


@router.delete("/openings/{opening_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_opening(opening_id: str, db: DB, _: Coordinator) -> Response:
    if db.openings.delete_one({"_id": _oid(opening_id, "Opening")}).deleted_count == 0:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Opening not found.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/skills/preview", response_model=list[RequiredSkill])
def preview_skills(data: SkillPreviewIn, _: Staff) -> list[RequiredSkill]:
    """Show which skills HireIQ will match on before an opening is saved."""
    return [RequiredSkill(**s) for s in repo.required_skills(data.jd_text)]


# ---------- coordinator overview ----------


@router.get("/coordinator/overview", response_model=Overview)
def overview(db: DB, _: Coordinator) -> Overview:
    students = list(db.users.find({"role": "student"}, {"batch_year": 1}))
    by_batch = Counter(str(s.get("batch_year", "unknown")) for s in students)
    return Overview(
        companies=db.companies.count_documents({}),
        open_openings=db.openings.count_documents({"status": "open"}),
        closed_openings=db.openings.count_documents({"status": "closed"}),
        students=len(students),
        students_with_resume=db.resumes.count_documents({}),
        recruiters=db.users.count_documents({"role": "recruiter"}),
        students_by_batch=dict(sorted(by_batch.items())),
    )
