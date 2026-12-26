"""FastAPI application entry point.

Run from the project root:
    uvicorn backend.main:app --reload --port 8000
"""

from __future__ import annotations

import logging
import threading
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pymongo.errors import ConnectionFailure

from ai_engine.preprocessing import preprocess
from backend.config import get_settings
from backend.db import DatabaseNotConfiguredError, ensure_indexes, get_db
from backend.routes import (
    analysis,
    auth,
    placement,
    public,
    recruiter,
    students,
    upload,
    voice,
)

settings = get_settings()
logging.basicConfig(
    level=settings.log_level,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("hireiq")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Create MongoDB indexes at startup. The app still starts without a DB
    (health checks work), but DB-backed routes will return 503."""
    try:
        ensure_indexes(get_db())
    except DatabaseNotConfiguredError:
        logger.warning("MONGODB_URI not set: accounts and placement data are unavailable.")
    except Exception:
        logger.exception("Could not reach MongoDB at startup")
    # Load nltk, scikit-learn and WordNet in the background. Doing it here in the
    # foreground made every cold start wait for them (seconds), even for a plain
    # sign-in. In the background, sign-in and list pages answer at once, and the
    # text pipeline is usually ready by the time someone uploads a resume.
    threading.Thread(target=_warm_text_pipeline, name="warm-text", daemon=True).start()
    yield


def _warm_text_pipeline() -> None:
    try:
        preprocess("warm up")
    except Exception:
        logger.exception("Text pipeline warm-up failed")


app = FastAPI(
    title="HireIQ API",
    version="0.3.0",
    description="Campus placement platform: resume matching for students, recruiters and coordinators.",
    lifespan=lifespan,
)


# Registered before CORS so CORS wraps it: an unexpected error still returns a
# JSON reply WITH CORS headers. Without this, Starlette's last-resort 500 has no
# CORS headers, the browser drops it, and the UI can only say "cannot reach the
# server" instead of a real message.
@app.middleware("http")
async def unexpected_errors(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    try:
        return await call_next(request)
    except Exception:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content={"detail": "Something went wrong on our side. Please try again."},
        )


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=False,  # No cookies: the login token travels in the Authorization header.
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    # X-Visitor-Id: a random browser id used only to count unique visitors (decision 68).
    allow_headers=["Authorization", "Content-Type", "X-Visitor-Id"],
)

app.include_router(auth.router)
app.include_router(placement.router)
app.include_router(students.router)
app.include_router(recruiter.router)
app.include_router(analysis.router)
app.include_router(upload.router)
app.include_router(voice.router)
app.include_router(public.router)


@app.exception_handler(DatabaseNotConfiguredError)
async def db_not_configured(request: Request, exc: DatabaseNotConfiguredError) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": "Database is not configured."})


@app.exception_handler(ConnectionFailure)
async def db_unreachable(request: Request, exc: ConnectionFailure) -> JSONResponse:
    logger.error("Database unreachable: %s", type(exc).__name__)
    return JSONResponse(
        status_code=503,
        content={"detail": "The database is unreachable. Please try again shortly."},
        headers={"Retry-After": "30"},
    )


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
