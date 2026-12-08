"""Standard retrieval and classification metrics, implemented from their definitions.

Written by hand (not imported) so every formula can be explained in an interview,
and each one is unit-tested against hand-computed values in tests/test_metrics.py.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(frozen=True)
class PRF:
    """Precision, recall and F1 with the counts they came from."""

    precision: float
    recall: float
    f1: float
    tp: int
    fp: int
    fn: int


def prf_from_counts(tp: int, fp: int, fn: int) -> PRF:
    """Precision = TP/(TP+FP), recall = TP/(TP+FN), F1 = their harmonic mean.

    An empty denominator gives 0.0 (nothing predicted / nothing to find).
    """
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return PRF(precision, recall, f1, tp, fp, fn)


def set_counts(predicted: set[str], gold: set[str]) -> tuple[int, int, int]:
    """(TP, FP, FN) for one predicted set against one gold set."""
    tp = len(predicted & gold)
    return tp, len(predicted - gold), len(gold - predicted)


def precision_at_k(ranked_grades: Sequence[int], k: int, min_grade: int = 1) -> float:
    """Share of the top-k results whose grade is at least ``min_grade``."""
    if k <= 0:
        raise ValueError("k must be positive")
    top = ranked_grades[:k]
    return sum(1 for g in top if g >= min_grade) / k


def dcg_at_k(ranked_grades: Sequence[int], k: int) -> float:
    """Discounted cumulative gain: sum of (2^grade - 1) / log2(rank + 1)."""
    return float(sum((2**g - 1) / math.log2(i + 2) for i, g in enumerate(ranked_grades[:k])))


def ndcg_at_k(ranked_grades: Sequence[int], k: int) -> float:
    """DCG divided by the DCG of the ideal (best possible) ordering; 1.0 is perfect."""
    ideal = dcg_at_k(sorted(ranked_grades, reverse=True), k)
    return dcg_at_k(ranked_grades, k) / ideal if ideal > 0 else 0.0


def reciprocal_rank(ranked_grades: Sequence[int], min_grade: int = 2) -> float:
    """1 / rank of the first result with grade >= ``min_grade`` (0 if none)."""
    for i, g in enumerate(ranked_grades):
        if g >= min_grade:
            return 1 / (i + 1)
    return 0.0


def mean(values: Sequence[float]) -> float:
    """Arithmetic mean (0.0 for an empty sequence)."""
    return sum(values) / len(values) if values else 0.0
