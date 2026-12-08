"""Orchestrates one analysis: preprocess -> score -> LLM insights + questions."""

from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from typing import Any

from ai_engine.llm_router import LLMRouter
from ai_engine.preprocessing import preprocess
from ai_engine.scorer import get_cosine_similarity, get_final_score, weighted_match
from backend.schemas import AnalyzeResponse, InterviewQuestion, QuestionType

logger = logging.getLogger(__name__)

# Temporary fixed skill list. Phase 3 replaces this with skills extracted from the JD.
REQUIRED_SKILLS: dict[str, int] = {
    "python": 3,
    "sql": 2,
    "machine learning": 4,
    "aws": 2,
    "deep learning": 4,
    "nlp": 3,
}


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


def get_full_analysis(resume_text: str, jd_text: str) -> AnalyzeResponse:
    """Run the full analysis for one resume and job description."""
    resume = preprocess(resume_text)
    jd = preprocess(jd_text)

    cosine = get_cosine_similarity(resume, jd)
    matched, missing, match_percent = weighted_match(resume, REQUIRED_SKILLS)
    final_score = get_final_score(match_percent, cosine, has_jd=True)
    scores = {
        "ats_score": final_score,
        "cosine_score": cosine,
        "skill_match_percent": match_percent,
        "matched_skills": matched,
        "missing_skills": missing,
    }
    logger.info(
        "Scoring done: ats=%.2f cosine=%.2f skills=%.2f", final_score, cosine, match_percent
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
        ats_score=final_score,
        cosine_score=cosine,
        skill_match_percent=match_percent,
        matched_skills=matched,
        missing_skills=missing,
        summary=str(data.get("summary") or ""),
        strengths=_as_str_list(data.get("strengths")),
        weaknesses=_as_str_list(data.get("weaknesses")),
        opportunities=_as_str_list(data.get("opportunities")),
        threats=_as_str_list(data.get("threats")),
        advice=str(data.get("career_advice") or data.get("advice") or ""),
        questions=normalize_questions(questions.data),
        llm_used=insights.provider,
    )
