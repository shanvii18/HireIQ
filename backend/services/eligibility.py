"""Is a student eligible for an opening? Pure function, used by students and recruiters."""

from __future__ import annotations

from typing import Any


def check_eligibility(
    student: dict[str, Any], eligibility: dict[str, Any]
) -> tuple[bool, list[str]]:
    """Compare a student's branch, CGPA and batch with an opening's criteria.

    Returns (eligible, reasons-if-not). An empty branch list means all branches.
    """
    reasons: list[str] = []
    branches = eligibility.get("branches") or []
    if branches and student.get("branch") not in branches:
        reasons.append(f"Open to {', '.join(branches)} only")
    min_cgpa = float(eligibility.get("min_cgpa") or 0)
    cgpa = student.get("cgpa")
    if min_cgpa > 0 and (cgpa is None or float(cgpa) < min_cgpa):
        reasons.append(f"Needs CGPA ≥ {min_cgpa:g}")
    batch = eligibility.get("batch_year")
    if batch and student.get("batch_year") != batch:
        reasons.append(f"For the {batch} batch")
    return not reasons, reasons
