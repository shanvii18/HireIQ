"""Scoring: weighted skill match, TF-IDF cosine similarity, and the combined score.

All scores are on a 0-100 scale and returned as plain Python floats
(not numpy types) so they serialise cleanly to JSON.
"""

from __future__ import annotations

import math
import re
from collections import Counter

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


# A word starts with a letter/digit and may contain . + # (keeps "c++", "node.js").
TOKEN_PATTERN = re.compile(r"(?u)\b\w[\w.+#]*")

# With exactly two documents a term occurs in one or both, so scikit-learn's
# smoothed idf, ln((1 + n) / (1 + df)) + 1 with n = 2, takes only two values.
_IDF_ONE_DOC = math.log(3 / 2) + 1
_IDF_BOTH = 1.0


def _tfidf(counts: Counter[str], other: Counter[str]) -> dict[str, float]:
    return {t: c * (_IDF_BOTH if t in other else _IDF_ONE_DOC) for t, c in counts.items()}


def get_cosine_similarity(resume_text: str, jd_text: str) -> float:
    """TF-IDF cosine similarity between resume and JD, 0-100.

    Computes exactly what scikit-learn's TfidfVectorizer (default settings,
    TOKEN_PATTERN) + cosine_similarity give for these two documents, without
    fitting a vectorizer per pair, which matters when a recruiter ranks a
    whole batch (measured in results/latency_ranking.md).
    tests/test_scorer_equivalence.py checks the two agree.
    """
    a = Counter(TOKEN_PATTERN.findall(resume_text.lower()))
    b = Counter(TOKEN_PATTERN.findall(jd_text.lower()))
    if not a or not b:
        return 0.0
    va, vb = _tfidf(a, b), _tfidf(b, a)
    dot = sum(w * vb[t] for t, w in va.items() if t in vb)
    norm = math.sqrt(sum(w * w for w in va.values())) * math.sqrt(sum(w * w for w in vb.values()))
    return round(dot / norm * 100, 2)


def get_final_score(match_percent: float, cosine_score: float, has_skills: bool = True) -> float:
    """Combine scores: 60% skill match + 40% text similarity.

    If the JD names no known skills (has_skills=False), the skill part is
    meaningless, so the score is the text similarity alone.
    """
    if not has_skills:
        return round(float(cosine_score), 2)
    return round(match_percent * SKILL_WEIGHT + cosine_score * COSINE_WEIGHT, 2)
