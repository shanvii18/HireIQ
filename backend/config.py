"""App settings read from environment variables (and a local .env file in dev)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def _csv(value: str) -> list[str]:
    return [part.strip() for part in value.split(",") if part.strip()]


@dataclass(frozen=True)
class Settings:
    """Typed settings. Defaults are safe for local development."""

    allowed_origins: list[str] = field(default_factory=lambda: ["http://localhost:3000"])
    max_upload_mb: int = 5
    log_level: str = "INFO"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Load .env once (real environment variables win), then build Settings."""
    load_dotenv(PROJECT_ROOT / ".env", override=False)
    return Settings(
        allowed_origins=_csv(os.getenv("ALLOWED_ORIGINS", "http://localhost:3000")),
        max_upload_mb=int(os.getenv("MAX_UPLOAD_MB", "5")),
        log_level=os.getenv("LOG_LEVEL", "INFO").upper(),
    )
