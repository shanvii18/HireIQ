"""Shared handling for PDF uploads: size limit, then parse off the event loop."""

from __future__ import annotations

from fastapi import HTTPException, UploadFile, status
from starlette.concurrency import run_in_threadpool

from ai_engine.parser import ParsedPdf, ResumeParseError, extract_pdf
from backend.config import get_settings


async def read_pdf(file: UploadFile) -> ParsedPdf:
    """Return the PDF's text and page count, or raise 413 / 400."""
    parsed, _ = await read_pdf_with_bytes(file)
    return parsed


async def read_pdf_with_bytes(file: UploadFile) -> tuple[ParsedPdf, bytes]:
    """Like read_pdf, but also return the raw bytes (to keep the original file)."""
    settings = get_settings()
    limit = settings.max_upload_bytes
    # Read one byte past the limit so we can detect oversized files without
    # loading an arbitrarily large upload into memory.
    file_bytes = await file.read(limit + 1)
    if len(file_bytes) > limit:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE, f"File is larger than {settings.max_upload_mb} MB."
        )
    try:
        return await run_in_threadpool(extract_pdf, file_bytes), file_bytes
    except ResumeParseError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
