"""Scoring: weighted skill match, TF-IDF cosine similarity, and the combined score.

All scores are on a 0-100 scale and returned as plain Python floats
(not numpy types) so they serialise cleanly to JSON.
"""

from __future__ import annotations

import re

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

SKILL_WEIGHT = 0.6
COSINE_WEIGHT = 0.4


def _skill_pattern(skill: str) -> re.Pattern[str]:
    """Match a skill as a whole term. Handles skills ending in symbols like "c++"."""
    escaped = re.escape(skill.lower())
    return re.compile(rf"(?<![a-z0-9]){escaped}(?![a-z0-9+#])")


def weighted_match(
    resume_text: str, required_skills: dict[str, int]
) -> tuple[list[str], list[str], float]:
    """Check which required skills appear in the resume.

    Args:
        resume_text: preprocessed resume text.
        required_skills: skill -> importance weight.

    Returns:
        (matched skills, missing skills, weighted match percentage 0-100)
    """
    total_weight = sum(required_skills.values())
    if total_weight == 0:
        return [], [], 0.0

    text = resume_text.lower()
    matched: list[str] = []
    missing: list[str] = []
    matched_weight = 0
    for skill, weight in required_skills.items():
        if _skill_pattern(skill).search(text):
            matched.append(skill)
            matched_weight += weight
        else:
            missing.append(skill)

    return matched, missing, round(matched_weight / total_weight * 100, 2)


def get_cosine_similarity(resume_text: str, jd_text: str) -> float:
    """TF-IDF cosine similarity between resume and JD, 0-100."""
    if not resume_text.strip() or not jd_text.strip():
        return 0.0
    # A word starts with a letter/digit and may contain . + # (keeps "c++", "node.js").
    # Ruff S106 false positive: "token" means a word token here, not a secret.
    vectorizer = TfidfVectorizer(token_pattern=r"(?u)\b\w[\w.+#]*")  # noqa: S106
    vectors = vectorizer.fit_transform([resume_text, jd_text])
    score = float(cosine_similarity(vectors[0], vectors[1])[0][0])
    return round(score * 100, 2)


def get_final_score(match_percent: float, cosine_score: float, has_skills: bool = True) -> float:
    """Combine scores: 60% skill match + 40% text similarity.

    If the JD names no known skills (has_skills=False), the skill part is
    meaningless, so the score is the text similarity alone.
    """
    if not has_skills:
        return round(float(cosine_score), 2)
    return round(match_percent * SKILL_WEIGHT + cosine_score * COSINE_WEIGHT, 2)
