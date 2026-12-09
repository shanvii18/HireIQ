"""The hand-written TF-IDF cosine must equal scikit-learn's, which it replaced for speed."""

import json
import random
from pathlib import Path

import pytest
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from ai_engine.preprocessing import preprocess
from ai_engine.scorer import TOKEN_PATTERN, get_cosine_similarity

DATA = Path(__file__).resolve().parent.parent / "data" / "eval"


def sklearn_cosine(a: str, b: str) -> float:
    """The original implementation (Phase 1-8), kept here as the reference."""
    if not a.strip() or not b.strip():
        return 0.0
    vec = TfidfVectorizer(token_pattern=TOKEN_PATTERN.pattern)
    m = vec.fit_transform([a, b])
    return round(float(cosine_similarity(m[0], m[1])[0][0]) * 100, 2)


def test_matches_sklearn_on_every_eval_pair() -> None:
    resumes = [r["text"] for r in json.loads((DATA / "resumes.json").read_text(encoding="utf-8"))]
    jds = [j["text"] for j in json.loads((DATA / "jds.json").read_text(encoding="utf-8"))]
    for jd in jds:
        pj = preprocess(jd)
        for resume in resumes:
            pr = preprocess(resume)
            assert get_cosine_similarity(pr, pj) == pytest.approx(sklearn_cosine(pr, pj), abs=0.011)


def test_matches_sklearn_on_random_texts() -> None:
    rng = random.Random(7)  # noqa: S311 - test data, not security
    vocab = ["python", "c++", "node.js", "sql", "c#", "data", "api", "ml", "team", "x", "2024"]
    for _ in range(300):
        a = " ".join(rng.choices(vocab, k=rng.randint(1, 30)))
        b = " ".join(rng.choices(vocab, k=rng.randint(1, 30)))
        assert get_cosine_similarity(a, b) == pytest.approx(sklearn_cosine(a, b), abs=0.011)


@pytest.mark.parametrize(("a", "b"), [("", "python"), ("python", "   "), ("!!!", "python")])
def test_empty_or_tokenless_text_scores_zero(a: str, b: str) -> None:
    assert get_cosine_similarity(a, b) == 0.0
