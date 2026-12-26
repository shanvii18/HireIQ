"""Password hashing (Argon2) and login tokens (JWT, HS256)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from backend.config import get_settings

Role = Literal["student", "recruiter", "coordinator"]
ROLES: tuple[Role, ...] = ("student", "recruiter", "coordinator")

_ALGORITHM = "HS256"
# Argon2id with the library's recommended defaults: memory-hard, so GPU
# brute-force of a leaked hash is expensive. Each hash has its own random salt.
_hasher = PasswordHasher()


class TokenError(ValueError):
    """The token is missing, expired, tampered with or malformed."""


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def create_access_token(
    user_id: str, role: Role, now: datetime | None = None, *, demo: bool = False
) -> str:
    """Signed token saying "user X with role R".

    Normal tokens last JWT_EXPIRE_MINUTES; demo tokens carry `demo: true` and
    last only DEMO_TOKEN_MINUTES.
    """
    settings = get_settings()
    issued = now or datetime.now(UTC)
    minutes = settings.demo_token_minutes if demo else settings.jwt_expire_minutes
    payload: dict[str, Any] = {
        "sub": user_id,
        "role": role,
        "iat": issued,
        "exp": issued + timedelta(minutes=minutes),
    }
    if demo:
        payload["demo"] = True
    return jwt.encode(payload, settings.jwt_secret, algorithm=_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    """Verify signature and expiry; return the payload or raise TokenError."""
    try:
        payload: dict[str, Any] = jwt.decode(
            token,
            get_settings().jwt_secret,
            algorithms=[_ALGORITHM],  # pinned: never accept "none" or another algorithm
            options={"require": ["sub", "role", "exp"]},
        )
    except jwt.PyJWTError as exc:
        raise TokenError("Invalid or expired token") from exc
    if payload["role"] not in ROLES:
        raise TokenError("Unknown role")
    return payload
