"""MongoDB connection (Atlas in dev and prod; an in-memory mock in tests).

One MongoClient per process: it keeps its own connection pool and is
thread-safe, so every request shares it.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Any

from pymongo import ASCENDING, MongoClient
from pymongo.database import Database

from backend.config import get_settings

Doc = dict[str, Any]


class DatabaseNotConfiguredError(RuntimeError):
    """MONGODB_URI is not set."""


@lru_cache(maxsize=1)
def get_client() -> MongoClient[Doc]:
    uri = get_settings().mongodb_uri
    if not uri:
        raise DatabaseNotConfiguredError("MONGODB_URI is not set. See .env.example.")
    # Fail fast (5 s) instead of hanging a request if Atlas is unreachable.
    return MongoClient(uri, serverSelectionTimeoutMS=5000, appname="hireiq")


def get_db() -> Database[Doc]:
    """FastAPI dependency; tests override it with a mongomock database."""
    return get_client()[get_settings().mongodb_db]


def ensure_indexes(db: Database[Doc]) -> None:
    """Create indexes once at startup (idempotent: existing ones are kept)."""
    db.users.create_index([("email", ASCENDING)], unique=True)
    db.users.create_index([("role", ASCENDING), ("batch_year", ASCENDING)])
    db.companies.create_index([("name_lower", ASCENDING)], unique=True)
    db.openings.create_index([("company_id", ASCENDING), ("status", ASCENDING)])
    db.resumes.create_index([("user_id", ASCENDING)], unique=True)
    db.analyses.create_index([("user_id", ASCENDING), ("created_at", ASCENDING)])
