"""FastAPI dependencies: database, current user, role checks, rate limits."""

from __future__ import annotations

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pymongo.database import Database

from backend.config import get_settings
from backend.db import Doc, get_db
from backend.ratelimit import RateLimiter
from backend.repositories import users
from backend.security import Role, TokenError, decode_access_token

DB = Annotated[Database[Doc], Depends(get_db)]

_bearer = HTTPBearer(auto_error=False)

# Created once per process. Tests call .reset() between cases.
login_limiter = RateLimiter(limit=10, window_seconds=60)
analysis_limiter = RateLimiter(limit=get_settings().analyses_per_hour, window_seconds=3600)
# A mock interview is many short messages, so it gets its own, larger budget.
chat_limiter = RateLimiter(limit=get_settings().chat_messages_per_hour, window_seconds=3600)

_UNAUTHORIZED = HTTPException(
    status.HTTP_401_UNAUTHORIZED,
    "Please sign in again.",
    headers={"WWW-Authenticate": "Bearer"},
)


def current_user(
    db: DB,
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> Doc:
    """Resolve the Bearer token to a user document, or 401."""
    if creds is None:
        raise _UNAUTHORIZED
    try:
        payload = decode_access_token(creds.credentials)
    except TokenError as exc:
        raise _UNAUTHORIZED from exc
    user = users.get_by_id(db, payload["sub"])
    # A token for a deleted user, or one whose role changed, is no longer valid.
    if user is None or user["role"] != payload["role"]:
        raise _UNAUTHORIZED
    return user


CurrentUser = Annotated[Doc, Depends(current_user)]


def require_role(*roles: Role) -> Callable[[Doc], Doc]:
    """Dependency factory: allow only the given roles (403 otherwise)."""

    def checker(user: CurrentUser) -> Doc:
        if user["role"] not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Your role cannot do this.")
        return user

    return checker


Student = Annotated[Doc, Depends(require_role("student"))]
Recruiter = Annotated[Doc, Depends(require_role("recruiter"))]
Coordinator = Annotated[Doc, Depends(require_role("coordinator"))]
Staff = Annotated[Doc, Depends(require_role("recruiter", "coordinator"))]


def _too_many(retry_after: float) -> HTTPException:
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        f"Too many requests. Try again in {int(retry_after) + 1} seconds.",
        headers={"Retry-After": str(int(retry_after) + 1)},
    )


def limit_analyses(user: CurrentUser) -> Doc:
    """Each analysis spends LLM quota, so cap it per user."""
    wait = analysis_limiter.hit(str(user["_id"]))
    if wait:
        raise _too_many(wait)
    return user


AnalysisUser = Annotated[Doc, Depends(limit_analyses)]


def limit_chat(user: CurrentUser) -> Doc:
    """Per-user limit on interview chat messages."""
    wait = chat_limiter.hit(str(user["_id"]))
    if wait:
        raise _too_many(wait)
    return user


def limit_login(request: Request) -> None:
    """Slow down password guessing: 10 attempts per minute per client IP."""
    ip = request.client.host if request.client else "unknown"
    wait = login_limiter.hit(ip)
    if wait:
        raise _too_many(wait)
