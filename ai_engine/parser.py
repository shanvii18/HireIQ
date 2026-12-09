"""PDF to text extraction (framework-independent)."""

from __future__ import annotations

from dataclasses import dataclass

import fitz  # PyMuPDF

MAX_PAGES = 10


class ResumeParseError(ValueError):
    """Raised when the uploaded file is not a readable PDF with text."""


@dataclass(frozen=True)
class ParsedPdf:
    text: str
    page_count: int


def extract_pdf(file_bytes: bytes, max_pages: int = MAX_PAGES) -> ParsedPdf:
    """Extract text and the real page count from PDF bytes.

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
            page_count = len(doc)
            pages = [doc[i].get_text() for i in range(min(page_count, max_pages))]
    except Exception as exc:  # PyMuPDF raises several error types.
        raise ResumeParseError("The PDF could not be read. Is it corrupted?") from exc

    # Pages are joined with a newline so headings on a new page stay on their own line.
    text = "\n".join(pages).strip()
    if not text:
        raise ResumeParseError(
            "No text found in the PDF. Scanned image resumes are not supported yet."
        )
    return ParsedPdf(text=text, page_count=page_count)


def extract_text(file_bytes: bytes, max_pages: int = MAX_PAGES) -> str:
    """Text only (see extract_pdf)."""
    return extract_pdf(file_bytes, max_pages).text
