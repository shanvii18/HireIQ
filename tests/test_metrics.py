"""Metrics checked against values computed by hand."""

import math

import pytest

from eval.metrics import (
    dcg_at_k,
    mean,
    ndcg_at_k,
    precision_at_k,
    prf_from_counts,
    reciprocal_rank,
    set_counts,
)


def test_prf_basic() -> None:
    m = prf_from_counts(tp=8, fp=2, fn=8)
    assert m.precision == pytest.approx(0.8)
    assert m.recall == pytest.approx(0.5)
    assert m.f1 == pytest.approx(2 * 0.8 * 0.5 / 1.3)


def test_prf_empty_denominators() -> None:
    m = prf_from_counts(0, 0, 0)
    assert (m.precision, m.recall, m.f1) == (0.0, 0.0, 0.0)


def test_set_counts() -> None:
    assert set_counts({"a", "b", "x"}, {"a", "b", "c"}) == (2, 1, 1)


def test_precision_at_k() -> None:
    assert precision_at_k([2, 0, 1, 1], k=3) == pytest.approx(2 / 3)
    assert precision_at_k([2, 0, 1], k=3, min_grade=2) == pytest.approx(1 / 3)
    with pytest.raises(ValueError):
        precision_at_k([1], k=0)


def test_dcg_by_hand() -> None:
    # (2^2-1)/log2(2) + 0 + (2^1-1)/log2(4) = 3 + 0.5
    assert dcg_at_k([2, 0, 1], k=3) == pytest.approx(3.5)


def test_ndcg_by_hand() -> None:
    ideal = 3 + 1 / math.log2(3)  # ideal order [2, 1, 0]
    assert ndcg_at_k([2, 0, 1], k=3) == pytest.approx(3.5 / ideal)
    assert ndcg_at_k([2, 1, 0], k=3) == pytest.approx(1.0)
    assert ndcg_at_k([0, 0], k=2) == 0.0


def test_reciprocal_rank() -> None:
    assert reciprocal_rank([0, 1, 2]) == pytest.approx(1 / 3)
    assert reciprocal_rank([0, 1]) == 0.0


def test_mean() -> None:
    assert mean([1.0, 2.0]) == 1.5
    assert mean([]) == 0.0
