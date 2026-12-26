"""Data access for `companies` and `openings`."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from bson import ObjectId
from pymongo import DESCENDING
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from ai_engine.skills import extract_required_skills
from backend.db import Doc
from backend.placement_schemas import (
    CompanyIn,
    CompanyOut,
    CompanyPatch,
    OpeningIn,
    OpeningOut,
    OpeningPatch,
    RequiredSkill,
)


class CompanyNameTakenError(ValueError):
    """Another company already has this name."""


class CompanyInUseError(ValueError):
    """The company still has openings or recruiter accounts."""


def required_skills(jd_text: str) -> list[dict[str, Any]]:
    """Skills extracted from the JD, must-haves first, stored with the opening."""
    weights = extract_required_skills(jd_text)
    ordered = sorted(
        weights.items(), key=lambda kv: -kv[1]
    )  # stable: taxonomy order within a weight
    return [{"skill": s, "weight": w} for s, w in ordered]


# ---------- companies ----------


def _company_doc(data: CompanyIn | CompanyPatch) -> dict[str, Any]:
    doc = data.model_dump(exclude_unset=isinstance(data, CompanyPatch), mode="json")
    if doc.get("name"):
        doc["name_lower"] = doc["name"].lower()
    return doc


def company_out(doc: Doc, open_openings: int = 0) -> CompanyOut:
    return CompanyOut(
        id=str(doc["_id"]),
        name=doc["name"],
        industry=doc.get("industry", ""),
        website=doc.get("website"),
        description=doc.get("description", ""),
        open_openings=open_openings,
        created_at=doc["created_at"],
    )


def create_company(db: Database[Doc], data: CompanyIn, created_by: ObjectId) -> Doc:
    doc = _company_doc(data) | {"created_by": created_by, "created_at": datetime.now(UTC)}
    try:
        doc["_id"] = db.companies.insert_one(doc).inserted_id
    except DuplicateKeyError as exc:
        raise CompanyNameTakenError(f"A company named {data.name!r} already exists.") from exc
    return doc


def update_company(db: Database[Doc], oid: ObjectId, data: CompanyPatch) -> Doc | None:
    changes = _company_doc(data)
    try:
        if changes:
            db.companies.update_one({"_id": oid}, {"$set": changes})
    except DuplicateKeyError as exc:
        raise CompanyNameTakenError("Another company already has this name.") from exc
    company = db.companies.find_one({"_id": oid})
    if company and "name" in changes:
        # Openings store the company name for fast listing; keep it in sync.
        db.openings.update_many({"company_id": oid}, {"$set": {"company_name": changes["name"]}})
    return company


def delete_company(db: Database[Doc], oid: ObjectId) -> bool:
    if db.openings.count_documents({"company_id": oid}) or db.users.count_documents(
        {"company_id": oid}
    ):
        raise CompanyInUseError("Delete this company's openings and recruiter accounts first.")
    return db.companies.delete_one({"_id": oid}).deleted_count == 1


def list_companies(db: Database[Doc], scope: dict[str, Any] | None = None) -> list[CompanyOut]:
    """All companies in `scope` (demo or real, see deps.data_scope)."""
    scope = scope or {}
    open_counts: dict[Any, int] = {}
    for o in db.openings.find({"status": "open", **scope}, {"company_id": 1}):
        open_counts[o["company_id"]] = open_counts.get(o["company_id"], 0) + 1
    return [
        company_out(c, open_counts.get(c["_id"], 0))
        for c in db.companies.find(scope).sort("name_lower")
    ]


# ---------- openings ----------


def opening_out(doc: Doc) -> OpeningOut:
    return OpeningOut(
        id=str(doc["_id"]),
        company_id=str(doc["company_id"]),
        company_name=doc["company_name"],
        title=doc["title"],
        employment_type=doc["employment_type"],
        location=doc.get("location", ""),
        ctc_lpa=doc.get("ctc_lpa"),
        jd_text=doc["jd_text"],
        eligibility=doc["eligibility"],
        required_skills=[RequiredSkill(**s) for s in doc.get("required_skills", [])],
        status=doc["status"],
        created_at=doc["created_at"],
        updated_at=doc["updated_at"],
    )


def create_opening(db: Database[Doc], data: OpeningIn, company: Doc, created_by: ObjectId) -> Doc:
    now = datetime.now(UTC)
    doc = data.model_dump(exclude={"company_id"}, mode="json") | {
        "company_id": company["_id"],
        "company_name": company["name"],
        "required_skills": required_skills(data.jd_text),
        "status": "open",
        "created_by": created_by,
        "created_at": now,
        "updated_at": now,
    }
    doc["_id"] = db.openings.insert_one(doc).inserted_id
    return doc


def update_opening(db: Database[Doc], oid: ObjectId, data: OpeningPatch) -> Doc | None:
    changes = data.model_dump(exclude_unset=True, mode="json")
    if "jd_text" in changes:
        changes["required_skills"] = required_skills(changes["jd_text"])
    changes["updated_at"] = datetime.now(UTC)
    db.openings.update_one({"_id": oid}, {"$set": changes})
    return db.openings.find_one({"_id": oid})


def list_openings(
    db: Database[Doc],
    *,
    company_id: ObjectId | None = None,
    status: str | None = None,
    scope: dict[str, Any] | None = None,
) -> list[Doc]:
    query: dict[str, Any] = dict(scope or {})
    if company_id is not None:
        query["company_id"] = company_id
    if status is not None:
        query["status"] = status
    return list(db.openings.find(query).sort("created_at", DESCENDING))
