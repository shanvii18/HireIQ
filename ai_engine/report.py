"""The deterministic part of a student report: skill categories, ATS keywords
and resume health. No LLM is involved, so it is fast, free and repeatable."""

from __future__ import annotations

from dataclasses import dataclass

from ai_engine.keywords import KeywordAudit, keyword_audit
from ai_engine.resume_audit import ResumeAudit, audit_resume
from ai_engine.skills import CATEGORY_OF, SKILL_CATEGORIES, extract_skills, infer_skills


@dataclass(frozen=True)
class CategoryCoverage:
    category: str
    required: int
    matched: int
    on_resume: int


@dataclass(frozen=True)
class DeepReport:
    categories: list[CategoryCoverage]
    keywords: KeywordAudit
    audit: ResumeAudit
    resume_skills: list[str]


def category_coverage(
    resume_skills: set[str], required_skills: list[str]
) -> list[CategoryCoverage]:
    """Per taxonomy category: skills the JD asks for, how many you have, and
    how many skills of that category your resume shows overall. Categories with
    nothing on either side are dropped; JD-relevant ones come first."""
    rows = []
    for category, skills in SKILL_CATEGORIES.items():
        req = [s for s in required_skills if CATEGORY_OF.get(s) == category]
        mine = [s for s in skills if s in resume_skills]
        if req or mine:
            rows.append(
                CategoryCoverage(
                    category=category,
                    required=len(req),
                    matched=sum(1 for s in req if s in resume_skills),
                    on_resume=len(mine),
                )
            )
    rows.sort(key=lambda r: (-r.required, -r.on_resume))
    return rows


def build_report(
    resume_text: str, jd_text: str, required_skills: list[str], page_count: int | None = None
) -> DeepReport:
    resume_skills = extract_skills(resume_text)
    return DeepReport(
        # Same evidence rule as the score, so the chart never contradicts it.
        categories=category_coverage(
            set(resume_skills) | infer_skills(resume_skills).keys(), required_skills
        ),
        keywords=keyword_audit(resume_text, jd_text),
        audit=audit_resume(resume_text, page_count),
        resume_skills=resume_skills,
    )
