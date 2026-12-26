"""App settings read from environment variables (and a local .env file in dev)."""

from __future__ import annotations

import logging
import os
import secrets
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parent.parent
logger = logging.getLogger(__name__)


def _csv(value: str) -> list[str]:
    return [part.strip() for part in value.split(",") if part.strip()]


@dataclass(frozen=True)
class Settings:
    """Typed settings. Defaults are safe for local development."""

    allowed_origins: list[str] = field(default_factory=lambda: ["http://localhost:3000"])
    max_upload_mb: int = 5
    log_level: str = "INFO"
    mongodb_uri: str = ""
    mongodb_db: str = "hireiq"
    # Signs login tokens. Must be a long random string in production.
    jwt_secret: str = field(default="", repr=False)
    jwt_expire_minutes: int = 480
    # Per-user limit on analyses (each one costs LLM quota).
    analyses_per_hour: int = 20
    chat_messages_per_hour: int = 60
    # Public demo (decision 68): off unless DEMO_ENABLED=true.
    demo_enabled: bool = False
    demo_token_minutes: int = 30
    # Guest checks (no login, no AI) per visitor IP per hour.
    guest_checks_per_hour: int = 30

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Load .env once (real environment variables win), then build Settings."""
    load_dotenv(PROJECT_ROOT / ".env", override=False)
    jwt_secret = os.getenv("JWT_SECRET", "")
    if len(jwt_secret) < 32:
        # A random secret keeps local dev working, but every restart logs everyone out.
        logger.warning("JWT_SECRET missing or shorter than 32 chars; using a random one.")
        jwt_secret = secrets.token_urlsafe(48)
    return Settings(
        allowed_origins=_csv(os.getenv("ALLOWED_ORIGINS", "http://localhost:3000")),
        max_upload_mb=int(os.getenv("MAX_UPLOAD_MB", "5")),
        log_level=os.getenv("LOG_LEVEL", "INFO").upper(),
        mongodb_uri=os.getenv("MONGODB_URI", ""),
        mongodb_db=os.getenv("MONGODB_DB", "hireiq"),
        jwt_secret=jwt_secret,
        jwt_expire_minutes=int(os.getenv("JWT_EXPIRE_MINUTES", "480")),
        analyses_per_hour=int(os.getenv("ANALYSES_PER_HOUR", "20")),
        chat_messages_per_hour=int(os.getenv("CHAT_MESSAGES_PER_HOUR", "60")),
        demo_enabled=os.getenv("DEMO_ENABLED", "false").strip().lower()
        in {"1", "true", "yes", "on"},
        demo_token_minutes=int(os.getenv("DEMO_TOKEN_MINUTES", "30")),
        guest_checks_per_hour=int(os.getenv("GUEST_CHECKS_PER_HOUR", "30")),
    )
