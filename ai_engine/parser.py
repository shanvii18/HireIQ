"""PDF to text extraction (framework-independent)."""

from __future__ import annotations

import fitz  # PyMuPDF

MAX_PAGES = 10


class ResumeParseError(ValueError):
    """Raised when the uploaded file is not a readable PDF with text."""


def extract_text(file_bytes: bytes, max_pages: int = MAX_PAGES) -> str:
    """Extract text from PDF bytes.

    Args:
        file_bytes: raw PDF content.
        max_pages: pages beyond this are ignored (protects against huge files).

    Raises:
        ResumeParseError: empty file, not a PDF, or no extractable text
            (for example, a scanned image without OCR).
    """
    if not file_bytes:
        raise ResumeParseError("The uploaded file is empty.")
    if not file_bytes.startswith(b"%PDF"):
        raise ResumeParseError("Only PDF files are supported.")

    try:
        with fitz.open(stream=file_bytes, filetype="pdf") as doc:
            pages = [doc[i].get_text() for i in range(min(len(doc), max_pages))]
    except Exception as exc:  # PyMuPDF raises several error types.
        raise ResumeParseError("The PDF could not be read. Is it corrupted?") from exc

    text = " ".join(pages).strip()
    if not text:
        raise ResumeParseError(
            "No text found in the PDF. Scanned image resumes are not supported yet."
        )
    return text
