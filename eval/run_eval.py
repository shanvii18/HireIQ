"""Evaluate skill extraction and resume-JD matching on the labelled dataset.

Usage (from the project root):
    python -m eval.run_eval                 # writes results/eval_matching.{json,md}
    python -m eval.run_eval --out-dir tmp   # write elsewhere (used by CI)

No LLM or network calls: the scores are fully deterministic and reproducible.
"""

from __future__ import annotations

import argparse
import csv
import json
import platform
import subprocess
import sys
from collections import defaultdict
from collections.abc import Callable
from dataclasses import asdict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from ai_engine.matching import compute_scores, skill_match
from ai_engine.preprocessing import preprocess
from ai_engine.scorer import get_cosine_similarity, get_final_score, weighted_match
from ai_engine.skills import extract_required_skills, extract_skills
from eval.metrics import (
    mean,
    ndcg_at_k,
    precision_at_k,
    prf_from_counts,
    reciprocal_rank,
    set_counts,
)

DATA_DIR = Path(__file__).resolve().parent.parent / "data" / "eval"
SHORTLIST_GRADE = 2  # grade 2 = "would shortlist"
SHORTLIST_THRESHOLD = 50.0  # score >= 50 counts as "shortlist"; fixed before running
K_PRECISION = 3
K_NDCG = 5

# The fixed skill list the API used before Phase 3, kept only to measure the baseline.
LEGACY_FIXED_SKILLS = {
    "python": 3,
    "sql": 2,
    "machine learning": 4,
    "aws": 2,
    "deep learning": 4,
    "nlp": 3,
}

ScoreFn = Callable[[str, str], float]


def legacy_ats(resume: str, jd: str) -> float:
    """Phase 1 system: fixed 6-skill list (ignores the JD) + TF-IDF cosine."""
    r, j = preprocess(resume), preprocess(jd)
    _, _, pct = weighted_match(r, LEGACY_FIXED_SKILLS)
    return get_final_score(pct, get_cosine_similarity(r, j))


def tfidf_only(resume: str, jd: str) -> float:
    """TF-IDF cosine similarity alone."""
    return get_cosine_similarity(preprocess(resume), preprocess(jd))


def jd_skills_only(resume: str, jd: str) -> float:
    """Weighted match against skills extracted from the JD, alone."""
    _, _, pct = skill_match(set(extract_skills(resume)), extract_required_skills(jd))
    return pct


def hybrid_ats(resume: str, jd: str) -> float:
    """Current API score: 60% JD skill match + 40% TF-IDF cosine."""
    return compute_scores(resume, jd).ats_score


METHODS: dict[str, tuple[ScoreFn, str]] = {
    "legacy_fixed_skills": (legacy_ats, "Before Phase 3: fixed 6 ML skills + TF-IDF"),
    "tfidf_cosine": (tfidf_only, "TF-IDF cosine only"),
    "jd_skill_match": (jd_skills_only, "Weighted match on JD-extracted skills only"),
    "hybrid_ats": (hybrid_ats, "Current API: 0.6 skill match + 0.4 TF-IDF"),
}


def load_dataset(
    data_dir: Path,
) -> tuple[dict[str, Any], dict[str, str], list[tuple[str, str, int]]]:
    """Return (jds by id, resume text by id, [(jd_id, resume_id, grade)])."""
    jds = {j["id"]: j for j in json.loads((data_dir / "jds.json").read_text(encoding="utf-8"))}
    resumes = {
        r["id"]: r["text"]
        for r in json.loads((data_dir / "resumes.json").read_text(encoding="utf-8"))
    }
    with (data_dir / "pairs.csv").open(encoding="utf-8") as f:
        pairs = [
            (row["jd_id"], row["resume_id"], int(row["relevance"])) for row in csv.DictReader(f)
        ]
    return jds, resumes, pairs


def evaluate_skill_extraction(jds: dict[str, Any]) -> dict[str, Any]:
    """Micro-averaged precision/recall/F1 of JD skill extraction vs gold skills."""
    tp = fp = fn = 0
    per_jd = {}
    for jd_id, jd in jds.items():
        predicted = set(extract_required_skills(jd["text"]))
        gold = set(jd["gold_skills"])
        t, f_p, f_n = set_counts(predicted, gold)
        tp, fp, fn = tp + t, fp + f_p, fn + f_n
        per_jd[jd_id] = {
            "false_positives": sorted(predicted - gold),
            "false_negatives": sorted(gold - predicted),
        }
    return {"micro": asdict(prf_from_counts(tp, fp, fn)), "errors_per_jd": per_jd}


def evaluate_method(
    score_fn: ScoreFn,
    jds: dict[str, Any],
    resumes: dict[str, str],
    pairs: list[tuple[str, str, int]],
) -> dict[str, Any]:
    """Ranking metrics per JD (averaged) and shortlist classification over all pairs."""
    by_jd: dict[str, list[tuple[float, str, int]]] = defaultdict(list)
    tp = fp = fn = 0
    for jd_id, resume_id, grade in pairs:
        score = score_fn(resumes[resume_id], jds[jd_id]["text"])
        by_jd[jd_id].append((score, resume_id, grade))
        predicted = score >= SHORTLIST_THRESHOLD
        actual = grade >= SHORTLIST_GRADE
        tp += predicted and actual
        fp += predicted and not actual
        fn += actual and not predicted

    p_at_k, ndcg, rr = [], [], []
    for candidates in by_jd.values():
        # Highest score first; ties broken by resume id so results are deterministic.
        ranked = [g for _, _, g in sorted(candidates, key=lambda c: (-c[0], c[1]))]
        p_at_k.append(precision_at_k(ranked, K_PRECISION, min_grade=1))
        ndcg.append(ndcg_at_k(ranked, K_NDCG))
        rr.append(reciprocal_rank(ranked, min_grade=SHORTLIST_GRADE))

    return {
        f"precision_at_{K_PRECISION}": round(mean(p_at_k), 4),
        f"ndcg_at_{K_NDCG}": round(mean(ndcg), 4),
        "mrr": round(mean(rr), 4),
        "shortlist": {
            k: round(v, 4) if isinstance(v, float) else v
            for k, v in asdict(prf_from_counts(tp, fp, fn)).items()
        },
    }


def _git_commit() -> str:
    try:
        out = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],  # noqa: S607
            capture_output=True,
            text=True,
            check=True,
        )
        return out.stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def to_markdown(report: dict[str, Any]) -> str:
    """Human-readable results table."""
    ds, se = report["dataset"], report["skill_extraction"]["micro"]
    lines = [
        "# Matching evaluation results",
        "",
        f"Generated by `python -m eval.run_eval` at {report['generated_at']} (commit `{report['git_commit']}`).",
        f"Dataset: {ds['jds']} JDs, {ds['resumes']} resumes, {ds['pairs']} labelled pairs "
        f"({ds['shortlist_pairs']} graded 'shortlist'). Synthetic data, single annotator; see data/eval/README.md.",
        "",
        "## Skill extraction from job descriptions (micro-averaged)",
        "",
        "| Precision | Recall | F1 | TP | FP | FN |",
        "|---|---|---|---|---|---|",
        f"| {se['precision']:.3f} | {se['recall']:.3f} | {se['f1']:.3f} | {se['tp']} | {se['fp']} | {se['fn']} |",
        "",
        "## Resume ranking and shortlisting",
        "",
        f"Ranking metrics are averaged over JDs (8 candidates each). P@{K_PRECISION}: relevant = grade ≥ 1. "
        f"nDCG@{K_NDCG}: graded 0/1/2. MRR: first grade-2 candidate. "
        f"Shortlist: predicted if score ≥ {SHORTLIST_THRESHOLD:g}, actual if grade = 2.",
        "",
        f"| Method | P@{K_PRECISION} | nDCG@{K_NDCG} | MRR | Shortlist precision | Shortlist recall | Shortlist F1 |",
        "|---|---|---|---|---|---|---|",
    ]
    for name, m in report["methods"].items():
        s = m["shortlist"]
        lines.append(
            f"| {name} — {m['description']} | {m[f'precision_at_{K_PRECISION}']:.3f} | "
            f"{m[f'ndcg_at_{K_NDCG}']:.3f} | {m['mrr']:.3f} | {s['precision']:.3f} | {s['recall']:.3f} | {s['f1']:.3f} |"
        )
    lines += [
        "",
        "## Skill extraction errors per JD",
        "",
        "| JD | False positives | False negatives |",
        "|---|---|---|",
    ]
    for jd_id, err in report["skill_extraction"]["errors_per_jd"].items():
        lines.append(
            f"| {jd_id} | {', '.join(err['false_positives']) or '-'} | {', '.join(err['false_negatives']) or '-'} |"
        )
    return "\n".join(lines) + "\n"


def run(data_dir: Path = DATA_DIR) -> dict[str, Any]:
    """Run every evaluation and return the full report as a dict."""
    jds, resumes, pairs = load_dataset(data_dir)
    return {
        "generated_at": datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC"),
        "git_commit": _git_commit(),
        "python": platform.python_version(),
        "dataset": {
            "jds": len(jds),
            "resumes": len(resumes),
            "pairs": len(pairs),
            "shortlist_pairs": sum(1 for *_, g in pairs if g >= SHORTLIST_GRADE),
        },
        "settings": {
            "shortlist_threshold": SHORTLIST_THRESHOLD,
            "k_precision": K_PRECISION,
            "k_ndcg": K_NDCG,
        },
        "skill_extraction": evaluate_skill_extraction(jds),
        "methods": {
            name: {"description": desc, **evaluate_method(fn, jds, resumes, pairs)}
            for name, (fn, desc) in METHODS.items()
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR)
    parser.add_argument("--out-dir", type=Path, default=Path("results"))
    args = parser.parse_args()

    report = run(args.data_dir)
    args.out_dir.mkdir(parents=True, exist_ok=True)
    (args.out_dir / "eval_matching.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    markdown = to_markdown(report)
    (args.out_dir / "eval_matching.md").write_text(markdown, encoding="utf-8")
    # Windows consoles may use cp1252, which cannot print "≥"; replace instead of crashing.
    sys.stdout.write(
        markdown.encode(sys.stdout.encoding or "utf-8", "replace").decode(
            sys.stdout.encoding or "utf-8"
        )
    )


if __name__ == "__main__":
    main()
