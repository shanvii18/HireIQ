import fitz
import pytest

from ai_engine.parser import ResumeParseError, extract_text
from tests.conftest import make_pdf


def test_extracts_text_from_pdf() -> None:
    assert "Python developer" in extract_text(make_pdf("Python developer"))


def test_rejects_empty_file() -> None:
    with pytest.raises(ResumeParseError, match="empty"):
        extract_text(b"")


def test_rejects_non_pdf() -> None:
    with pytest.raises(ResumeParseError, match="Only PDF"):
        extract_text(b"hello, I am a text file")


def test_rejects_corrupted_pdf() -> None:
    with pytest.raises(ResumeParseError, match="could not be read"):
        extract_text(b"%PDF-1.7 garbage")


def test_rejects_pdf_without_text() -> None:
    doc = fitz.open()
    doc.new_page()
    blank = doc.tobytes()
    with pytest.raises(ResumeParseError, match="No text"):
        extract_text(blank)


def test_respects_max_pages() -> None:
    doc = fitz.open()
    for i in range(3):
        doc.new_page().insert_text((72, 72), f"page{i}")
    text = extract_text(doc.tobytes(), max_pages=2)
    assert "page1" in text and "page2" not in text
