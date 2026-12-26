"""Orchestrates one analysis: score (skills + TF-IDF) -> LLM insights + questions."""

from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict
from functools import lru_cache
from typing import Any

from ai_engine.llm_router import LLMRouter
from ai_engine.matching import compute_scores
from ai_engine.report import build_report
from backend.schemas import (
    AnalyzeResponse,
    CategoryCoverageOut,
    DeepReport,
    HealthCheckOut,
    InterviewQuestion,
    KeywordAuditOut,
    QuestionType,
    ResumeHealth,
)

logger = logging.getLogger(__name__)


@lru_cache(maxsize=1)
def get_router() -> LLMRouter:
    """One shared router per process (API clients are reused across requests)."""
    return LLMRouter()


def _as_str_list(value: Any) -> list[str]:
    """Coerce an LLM field into a list of non-empty strings."""
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list):
        return []
    return [str(v).strip() for v in value if str(v).strip()]


def _question_type(raw: Any) -> QuestionType:
    label = str(raw or "").lower()
    if "tech" in label:
        return "Technical"
    if "project" in label:
        return "Project-based"
    if "skill" in label or "gap" in label:
        return "Skill-gap"
    return "General"


def normalize_questions(data: dict[str, Any]) -> list[InterviewQuestion]:
    """Turn whatever shape the LLM returned into a clean list of questions.

    Accepts {"questions": [...]} or {"interview_questions": [...]} where each item
    is either a string or a dict with "question"/"text"/"q" and optional "type"/"level".
    A dict of lists grouped by category is flattened.
    """
    raw = data.get("questions") or data.get("interview_questions") or []
    if isinstance(raw, dict):
        raw = [
            item
            for group in raw.values()
            for item in (group if isinstance(group, list) else [group])
        ]
    if isinstance(raw, str):
        raw = [raw]
    if not isinstance(raw, list):
        return []

    questions: list[InterviewQuestion] = []
    for item in raw:
        if isinstance(item, str) and item.strip():
            questions.append(InterviewQuestion(question=item.strip()))
        elif isinstance(item, dict):
            text = item.get("question") or item.get("text") or item.get("q") or item.get("Question")
            if not isinstance(text, str) or not text.strip():
                continue
            level = item.get("level")
            questions.append(
                InterviewQuestion(
                    question=text.strip(),
                    type=_question_type(item.get("type") or item.get("category")),
                    level=str(level) if level else None,
                )
            )
    return questions


def deep_report(
    resume_text: str, jd_text: str, required_skills: list[str], page_count: int | None = None
) -> DeepReport:
    """Convert the ai_engine report dataclasses into the API schema."""
    rep = build_report(resume_text, jd_text, required_skills, page_count)
    a = rep.audit
    return DeepReport(
        categories=[CategoryCoverageOut(**asdict(c)) for c in rep.categories],
        keywords=KeywordAuditOut(
            present=rep.keywords.present,
            missing=rep.keywords.missing,
            coverage=rep.keywords.coverage,
        ),
        health=ResumeHealth(
            score=a.score,
            word_count=a.word_count,
            page_count=a.page_count,
            sections_found=a.sections_found,
            sections_missing=a.sections_missing,
            bullet_count=a.bullet_count,
            quantified_bullets=a.quantified_bullets,
            action_verb_bullets=a.action_verb_bullets,
            checks=[HealthCheckOut(**asdict(c)) for c in a.checks],
        ),
        resume_skills=rep.resume_skills,
    )


# Shown in `llm_used` when the AI sections were not run on purpose (guest and demo
# sessions). The frontend blurs those sections and asks the visitor to sign in.
AI_LOCKED = "locked"


def get_score_only_analysis(
    resume_text: str, jd_text: str, page_count: int | None = None
) -> AnalyzeResponse:
    """Everything that needs no LLM: scores, skills, keyword audit, health check.

    Same scoring code as get_full_analysis; the SWOT, advice and questions are
    left empty and marked locked.
    """
    result = compute_scores(resume_text, jd_text)
    return AnalyzeResponse(
        ats_score=result.ats_score,
        cosine_score=result.cosine_score,
        skill_match_percent=result.skill_match_percent,
        matched_skills=result.matched_skills,
        missing_skills=result.missing_skills,
        inferred_skills=result.inferred_skills,
        summary="",
        strengths=[],
        weaknesses=[],
        opportunities=[],
        threats=[],
        advice="",
        questions=[],
        llm_used=AI_LOCKED,
        report=deep_report(resume_text, jd_text, list(result.required_skills), page_count),
    )


def get_full_analysis(
    resume_text: str, jd_text: str, page_count: int | None = None
) -> AnalyzeResponse:
    """Run the full analysis for one resume and job description."""
    result = compute_scores(resume_text, jd_text)
    missing = result.missing_skills
    scores = {
        "ats_score": result.ats_score,
        "cosine_score": result.cosine_score,
        "skill_match_percent": result.skill_match_percent,
        "matched_skills": result.matched_skills,
        "missing_skills": missing,
        "skills_shown_by_evidence": result.inferred_skills,
    }
    logger.info(
        "Scoring done: ats=%.2f cosine=%.2f skills=%.2f required=%d",
        result.ats_score,
        result.cosine_score,
        result.skill_match_percent,
        len(result.required_skills),
    )

    # The two LLM calls are independent, so run them in parallel to halve wait time.
    router = get_router()
    with ThreadPoolExecutor(max_workers=2) as pool:
        insights_future = pool.submit(router.generate_insights, resume_text, jd_text, scores)
        questions_future = pool.submit(router.generate_questions, resume_text, jd_text, missing)
        insights = insights_future.result()
        questions = questions_future.result()

    logger.info("LLM done: insights=%s questions=%s", insights.provider, questions.provider)
    data = insights.data
    return AnalyzeResponse(
        ats_score=result.ats_score,
        cosine_score=result.cosine_score,
        skill_match_percent=result.skill_match_percent,
        matched_skills=result.matched_skills,
        missing_skills=missing,
        inferred_skills=result.inferred_skills,
        summary=str(data.get("summary") or ""),
        strengths=_as_str_list(data.get("strengths")),
        weaknesses=_as_str_list(data.get("weaknesses")),
        opportunities=_as_str_list(data.get("opportunities")),
        threats=_as_str_list(data.get("threats")),
        advice=str(data.get("career_advice") or data.get("advice") or ""),
        questions=normalize_questions(questions.data),
        llm_used=insights.provider,
        report=deep_report(resume_text, jd_text, list(result.required_skills), page_count),
    )
