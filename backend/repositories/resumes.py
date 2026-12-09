"""Data access for `resumes`: one current resume per student (text, not the PDF)."""

from __future__ import annotations

from datetime import UTC, datetime

from bson import ObjectId
from pymongo.database import Database

from ai_engine.resume_audit import audit_resume
from ai_engine.skills import extract_skills
from backend.db import Doc
from backend.student_schemas import ResumeMeta


def save(
    db: Database[Doc],
    user_id: ObjectId,
    file_name: str,
    text: str,
    page_count: int,
    pdf_stored: bool = False,
) -> Doc:
    """Insert or replace the student's resume, with skills and audit pre-computed."""
    audit = audit_resume(text, page_count)
    doc = {
        "user_id": user_id,
        "file_name": file_name[:120],
        "text": text,
        "page_count": page_count,
        "word_count": audit.word_count,
        "skills": extract_skills(text),
        "health_score": audit.score,
        "pdf_stored": pdf_stored,
        "uploaded_at": datetime.now(UTC),
    }
    db.resumes.replace_one({"user_id": user_id}, doc, upsert=True)
    return doc


def get(db: Database[Doc], user_id: ObjectId) -> Doc | None:
    return db.resumes.find_one({"user_id": user_id})


def delete(db: Database[Doc], user_id: ObjectId) -> bool:
    return db.resumes.delete_one({"user_id": user_id}).deleted_count == 1


def meta(doc: Doc) -> ResumeMeta:
    return ResumeMeta(
        file_name=doc["file_name"],
        uploaded_at=doc["uploaded_at"],
        page_count=doc["page_count"],
        word_count=doc["word_count"],
        skills=doc["skills"],
        health_score=doc["health_score"],
        pdf_stored=bool(doc.get("pdf_stored")),
    )
