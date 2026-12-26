"""Data access for the `users` collection. Routes never touch Mongo directly."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from backend.auth_schemas import StaffCreate, StudentSignup, UserPublic
from backend.db import Doc
from backend.security import hash_password


class EmailTakenError(ValueError):
    """An account with this email already exists."""


def to_object_id(value: str) -> ObjectId | None:
    """Parse a 24-hex id from a URL; None for anything malformed."""
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        return None


def to_public(doc: Doc) -> UserPublic:
    return UserPublic(
        id=str(doc["_id"]),
        name=doc["name"],
        email=doc["email"],
        role=doc["role"],
        branch=doc.get("branch"),
        batch_year=doc.get("batch_year"),
        cgpa=doc.get("cgpa"),
        roll_no=doc.get("roll_no"),
        company_id=str(doc["company_id"]) if doc.get("company_id") else None,
        created_at=doc["created_at"],
        demo=bool(doc.get("demo")),
    )


def _insert(db: Database[Doc], doc: dict[str, Any]) -> Doc:
    try:
        result = db.users.insert_one(doc)
    except DuplicateKeyError as exc:
        raise EmailTakenError("An account with this email already exists.") from exc
    doc["_id"] = result.inserted_id
    return doc


def create_student(db: Database[Doc], data: StudentSignup) -> Doc:
    doc = data.model_dump(exclude={"password"})
    doc.update(
        email=data.email.lower(),
        role="student",
        password_hash=hash_password(data.password),
        created_at=datetime.now(UTC),
    )
    return _insert(db, doc)


def create_staff(db: Database[Doc], data: StaffCreate, company_oid: ObjectId | None) -> Doc:
    doc: dict[str, Any] = {
        "name": data.name,
        "email": data.email.lower(),
        "role": data.role,
        "password_hash": hash_password(data.password),
        "created_at": datetime.now(UTC),
    }
    if company_oid is not None:
        doc["company_id"] = company_oid
    return _insert(db, doc)


def get_by_email(db: Database[Doc], email: str) -> Doc | None:
    return db.users.find_one({"email": email.lower()})


def get_by_id(db: Database[Doc], user_id: str) -> Doc | None:
    oid = to_object_id(user_id)
    return db.users.find_one({"_id": oid}) if oid else None


def list_staff(db: Database[Doc], scope: dict[str, Any] | None = None) -> list[Doc]:
    query = {"role": {"$in": ["recruiter", "coordinator"]}, **(scope or {})}
    return list(db.users.find(query).sort("created_at", -1))
