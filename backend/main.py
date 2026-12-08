"""FastAPI application entry point.

Run from the project root:
    uvicorn backend.main:app --reload --port 8000
"""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.config import get_settings
from backend.routes import analysis, upload

settings = get_settings()
logging.basicConfig(
    level=settings.log_level,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("hireiq")

app = FastAPI(
    title="HireIQ API",
    version="0.2.0",
    description="Resume vs job-description matching with AI insights.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=False,  # No cookies are used; tokens (Phase 6) go in headers.
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

app.include_router(analysis.router)
app.include_router(upload.router)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Log the full error server-side but never leak internals to the client."""
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500, content={"detail": "Internal server error. Please try again later."}
    )


@app.get("/", tags=["Health"])
def home() -> dict[str, str]:
    """Simple liveness message (kept for backward compatibility)."""
    return {"message": "HireIQ running"}


@app.get("/health", tags=["Health"])
def health() -> dict[str, str]:
    """Health check for Docker, CI and hosting platforms."""
    return {"status": "ok"}
