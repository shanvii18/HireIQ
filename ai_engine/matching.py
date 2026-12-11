"""Resume vs job-description scoring used by both the API and the eval script.

Keeping one implementation guarantees the numbers in results/ describe exactly
what the API serves.
"""

from __future__ import annotations

from dataclasses import dataclass

from ai_engine.preprocessing import preprocess
from ai_engine.scorer import get_cosine_similarity, get_final_score
from ai_engine.skills import extract_required_skills, extract_skills, infer_skills


@dataclass(frozen=True)
class MatchScores:
    """All scores for one resume-JD pair (percentages are 0-100)."""

    ats_score: float
    cosine_score: float
    skill_match_percent: float
    matched_skills: list[str]
    missing_skills: list[str]
    required_skills: dict[str, int]
    # Matched skills that the resume shows through tools rather than by name,
    # with the evidence: {"machine learning": ["scikit-learn", "pytorch"]}.
    inferred_skills: dict[str, list[str]]


def skill_match(
    resume_skills: set[str], required: dict[str, int]
) -> tuple[list[str], list[str], float]:
    """Weighted share of required skills present in the resume.

    Returns:
        (matched, missing, percentage 0-100). Percentage is 0 if nothing is required.
    """
    matched = [s for s in required if s in resume_skills]
    missing = [s for s in required if s not in resume_skills]
    total = sum(required.values())
    if total == 0:
        return matched, missing, 0.0
    pct = sum(required[s] for s in matched) / total * 100
    return matched, missing, round(pct, 2)


def compute_scores(
    resume_text: str,
    jd_text: str,
    *,
    required: dict[str, int] | None = None,
    processed_jd: str | None = None,
    resume_skills: list[str] | None = None,
) -> MatchScores:
    """Score a resume against a JD.

    1. Extract weighted required skills from the JD and skills from the resume.
    2. Weighted skill match (must-have skills count double). A skill also counts
       when the resume shows it through specific tools (skills.SKILL_EVIDENCE),
       e.g. scikit-learn and PyTorch show machine learning.
    3. TF-IDF cosine similarity of the preprocessed texts.
    4. ATS score = 60% skill match + 40% cosine; cosine only if the JD names no known skills.

    The keyword-only arguments let a caller that scores many resumes against one
    JD (recruiter ranking) compute the JD side once. Passing them never changes
    the result, only skips repeated work.
    """
    if required is None:
        required = extract_required_skills(jd_text)
    if processed_jd is None:
        processed_jd = preprocess(jd_text)
    skills = set(resume_skills) if resume_skills is not None else set(extract_skills(resume_text))
    inferred = infer_skills(skills)
    matched, missing, skill_pct = skill_match(skills | inferred.keys(), required)
    cosine = get_cosine_similarity(preprocess(resume_text), processed_jd)
    ats = get_final_score(skill_pct, cosine, has_skills=bool(required))
    return MatchScores(
        ats_score=ats,
        cosine_score=cosine,
        skill_match_percent=skill_pct,
        matched_skills=matched,
        missing_skills=missing,
        required_skills=required,
        inferred_skills={s: inferred[s] for s in matched if s in inferred},
    )
