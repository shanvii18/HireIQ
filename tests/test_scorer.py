import pytest

from ai_engine.scorer import get_cosine_similarity, get_final_score, weighted_match


def test_weighted_match_counts_weights() -> None:
    matched, missing, pct = weighted_match("python and sql", {"python": 3, "sql": 1, "aws": 4})
    assert matched == ["python", "sql"]
    assert missing == ["aws"]
    assert pct == 50.0


def test_weighted_match_whole_words_only() -> None:
    # "java" must not match inside "javascript"
    matched, _, _ = weighted_match("javascript developer", {"java": 1})
    assert matched == []


def test_weighted_match_symbol_skills() -> None:
    matched, missing, _ = weighted_match("c++ developer", {"c++": 1, "c#": 1, "c": 1})
    assert matched == ["c++"]
    assert missing == ["c#", "c"]


def test_weighted_match_empty_skills() -> None:
    assert weighted_match("anything", {}) == ([], [], 0.0)


def test_cosine_identical_and_disjoint() -> None:
    assert get_cosine_similarity("python sql", "python sql") == pytest.approx(100.0)
    assert get_cosine_similarity("python sql", "java kafka") == 0.0


def test_cosine_empty_input() -> None:
    assert get_cosine_similarity("", "python") == 0.0


def test_cosine_returns_plain_float() -> None:
    assert type(get_cosine_similarity("python sql", "python java")) is float


def test_final_score_weights() -> None:
    assert get_final_score(100, 50) == 80.0
    # No known skills in the JD: fall back to text similarity alone.
    assert get_final_score(0, 42.5, has_skills=False) == 42.5
