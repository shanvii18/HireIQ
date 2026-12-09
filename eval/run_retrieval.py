"""Compare TF-IDF, BM25, dense embeddings and hybrids on the labelled dataset.

Usage (from the project root, after `pip install -r requirements-ml.txt`):
    python -m eval.run_retrieval              # writes results/eval_retrieval.{json,md}

The first run downloads the embedding model (~67 MB) from Hugging Face.
Latency is measured on the machine that runs the script and recorded with it.
"""

from __future__ import annotations

import argparse
import json
import platform
import statistics
import time
from collections import defaultdict
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np

from ai_engine.matching import compute_scores, skill_match
from ai_engine.preprocessing import preprocess
from ai_engine.retrieval import DEFAULT_MODEL, HybridIndex, embed, rrf
from ai_engine.scorer import get_cosine_similarity
from ai_engine.skills import extract_required_skills, extract_skills
from eval.metrics import mean, ndcg_at_k, precision_at_k, reciprocal_rank
from eval.run_eval import DATA_DIR, K_NDCG, K_PRECISION, SHORTLIST_GRADE, _git_commit, load_dataset

K_RECALL = 5
LATENCY_REPEATS = 20

# score(jd_id, resume_id) -> float, higher = better
Scorer = Callable[[str, str], float]


def ranking_metrics(scorer: Scorer, pairs: list[tuple[str, str, int]]) -> dict[str, float]:
    """P@3, nDCG@5, MRR over each JD's labelled candidates (same protocol as run_eval)."""
    by_jd: dict[str, list[tuple[float, str, int]]] = defaultdict(list)
    for jd_id, resume_id, grade in pairs:
        by_jd[jd_id].append((scorer(jd_id, resume_id), resume_id, grade))
    p, n, r = [], [], []
    for cands in by_jd.values():
        ranked = [g for _, _, g in sorted(cands, key=lambda c: (-c[0], c[1]))]
        p.append(precision_at_k(ranked, K_PRECISION, min_grade=1))
        n.append(ndcg_at_k(ranked, K_NDCG))
        r.append(reciprocal_rank(ranked, min_grade=SHORTLIST_GRADE))
    return {
        f"precision_at_{K_PRECISION}": round(mean(p), 4),
        f"ndcg_at_{K_NDCG}": round(mean(n), 4),
        "mrr": round(mean(r), 4),
    }


def fused_within_jd(a: Scorer, b: Scorer, pairs: list[tuple[str, str, int]]) -> Scorer:
    """RRF of two scorers, ranking only each JD's labelled candidates."""
    by_jd: dict[str, list[str]] = defaultdict(list)
    for jd_id, resume_id, _ in pairs:
        by_jd[jd_id].append(resume_id)
    fused: dict[tuple[str, str], float] = {}
    for jd_id, ids in by_jd.items():
        rank_a = sorted(range(len(ids)), key=lambda i: (-a(jd_id, ids[i]), ids[i]))
        rank_b = sorted(range(len(ids)), key=lambda i: (-b(jd_id, ids[i]), ids[i]))
        for i, score in rrf([rank_a, rank_b]).items():
            fused[(jd_id, ids[i])] = score
    return lambda jd_id, resume_id: fused[(jd_id, resume_id)]


def _median_ms(fn: Callable[[], object]) -> float:
    fn()  # warm-up (model load, caches)
    times = []
    for _ in range(LATENCY_REPEATS):
        start = time.perf_counter()
        fn()
        times.append((time.perf_counter() - start) * 1000)
    return round(statistics.median(times), 2)


def run(data_dir: Path = DATA_DIR) -> dict[str, Any]:
    jds, resumes, pairs = load_dataset(data_dir)
    rids = sorted(resumes)
    pos = {rid: i for i, rid in enumerate(rids)}
    texts = [resumes[r] for r in rids]

    embed(["warm-up"])  # load the model first so it is not counted as embedding time
    t0 = time.perf_counter()
    vectors = embed(texts)
    embed_ms_per_resume = round((time.perf_counter() - t0) * 1000 / len(texts), 2)
    index = HybridIndex.build(texts, vectors)

    # Precompute every JD's scores against all resumes once.
    bm25 = {j: index.bm25_scores(jds[j]["text"]) for j in jds}
    dense = {j: index.dense_scores(jds[j]["text"]) for j in jds}
    clean = {r: preprocess(resumes[r]) for r in rids}
    skills = {r: set(extract_skills(resumes[r])) for r in rids}
    required = {j: extract_required_skills(jds[j]["text"]) for j in jds}

    def tfidf(j: str, r: str) -> float:
        return get_cosine_similarity(clean[r], preprocess(jds[j]["text"]))

    def bm25_s(j: str, r: str) -> float:
        return float(bm25[j][pos[r]])

    def dense_s(j: str, r: str) -> float:
        return float(dense[j][pos[r]])

    def skill(j: str, r: str) -> float:
        return skill_match(skills[r], required[j])[2]

    def hybrid_ats(j: str, r: str) -> float:
        return compute_scores(resumes[r], jds[j]["text"]).ats_score

    def skill_dense(j: str, r: str) -> float:
        return 0.6 * skill(j, r) + 0.4 * 100 * dense_s(j, r)

    methods: dict[str, tuple[Scorer, str]] = {
        "tfidf_cosine": (tfidf, "TF-IDF cosine"),
        "bm25": (bm25_s, "BM25 (Okapi) over the 30 resumes"),
        "dense": (dense_s, f"Dense cosine, {DEFAULT_MODEL}"),
        "rrf_bm25_dense": (fused_within_jd(bm25_s, dense_s, pairs), "RRF of BM25 + dense"),
        "hybrid_ats": (hybrid_ats, "Current API: 0.6 skill match + 0.4 TF-IDF"),
        "skill_plus_dense": (skill_dense, "0.6 skill match + 0.4 dense cosine"),
        "rrf_skill_dense": (fused_within_jd(skill, dense_s, pairs), "RRF of skill match + dense"),
    }
    ranking = {
        name: {"description": desc, **ranking_metrics(fn, pairs)}
        for name, (fn, desc) in methods.items()
    }

    # Open retrieval: search all 30 resumes per JD; how many grade-2 resumes land in the top 5?
    relevant: dict[str, set[str]] = defaultdict(set)
    for jd_id, resume_id, grade in pairs:
        if grade >= SHORTLIST_GRADE:
            relevant[jd_id].add(resume_id)

    def recall(score_all: Callable[[str], np.ndarray[Any, Any]]) -> float:
        vals = []
        for j, rel in relevant.items():
            s = score_all(j)
            top = {rids[i] for i in sorted(range(len(rids)), key=lambda i: (-s[i], i))[:K_RECALL]}
            vals.append(len(top & rel) / len(rel))
        return round(mean(vals), 4)

    def tfidf_all(j: str) -> np.ndarray[Any, Any]:
        return np.array([tfidf(j, r) for r in rids])

    def rrf_all(j: str) -> np.ndarray[Any, Any]:
        fused = dict(index.search(jds[j]["text"], k=len(rids)))
        return np.array([fused.get(i, 0.0) for i in range(len(rids))])

    open_retrieval = {
        "tfidf_cosine": recall(tfidf_all),
        "bm25": recall(lambda j: bm25[j]),
        "dense": recall(lambda j: dense[j]),
        "rrf_bm25_dense": recall(rrf_all),
    }

    q = jds[sorted(jds)[0]]["text"]
    latency = {
        # JD preprocessed once per query, as the recruiter ranking does.
        "tfidf_cosine": _median_ms(
            lambda: [get_cosine_similarity(clean[r], pq) for pq in [preprocess(q)] for r in rids]
        ),
        "bm25": _median_ms(lambda: index.bm25_scores(q)),
        "dense": _median_ms(lambda: index.dense_scores(q)),
        "rrf_bm25_dense": _median_ms(lambda: index.search(q, k=10)),
    }

    return {
        "generated_at": datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC"),
        "commit": _git_commit(),
        "machine": f"{platform.system()} {platform.release()}, {platform.processor() or platform.machine()}, Python {platform.python_version()}",
        "model": DEFAULT_MODEL,
        "dataset": {"jds": len(jds), "resumes": len(resumes), "pairs": len(pairs)},
        "ranking": ranking,
        "open_retrieval_recall_at_5": open_retrieval,
        "latency_ms_per_query_30_resumes": latency,
        "embed_ms_per_resume": embed_ms_per_resume,
    }


def to_markdown(rep: dict[str, Any]) -> str:
    ds = rep["dataset"]
    lines = [
        "# Retrieval comparison: TF-IDF vs BM25 vs embeddings vs hybrids",
        "",
        f"Generated by `python -m eval.run_retrieval` at {rep['generated_at']} (commit `{rep['commit']}`).",
        f"Dataset: {ds['jds']} JDs, {ds['resumes']} resumes, {ds['pairs']} labelled pairs (synthetic, single annotator; see data/eval/README.md).",
        f"Embedding model: `{rep['model']}` via fastembed (ONNX, CPU). Machine: {rep['machine']}.",
        "",
        "## Ranking each JD's labelled candidates",
        "",
        f"Same protocol as `results/eval_matching.md`: P@{K_PRECISION} (relevant = grade ≥ 1), nDCG@{K_NDCG} (grades 0/1/2), MRR (first grade-2).",
        "",
        f"| Method | P@{K_PRECISION} | nDCG@{K_NDCG} | MRR |",
        "|---|---|---|---|",
    ]
    for name, m in rep["ranking"].items():
        lines.append(
            f"| {name} — {m['description']} | {m[f'precision_at_{K_PRECISION}']:.3f} | {m[f'ndcg_at_{K_NDCG}']:.3f} | {m['mrr']:.3f} |"
        )
    lines += [
        "",
        f"## Open retrieval: search all {ds['resumes']} resumes per JD",
        "",
        f"Recall@{K_RECALL}: share of each JD's grade-2 resumes found in the top {K_RECALL}, averaged over JDs. "
        "Unlabelled resumes count as not relevant, which can only understate recall.",
        "",
        f"| Method | Recall@{K_RECALL} |",
        "|---|---|",
        *(f"| {k} | {v:.3f} |" for k, v in rep["open_retrieval_recall_at_5"].items()),
        "",
        "## Latency (this machine)",
        "",
        f"Median of {LATENCY_REPEATS} runs, one JD scored against all {ds['resumes']} resumes, resumes already indexed. "
        f"Embedding a resume once at upload: {rep['embed_ms_per_resume']} ms (mean).",
        "",
        "| Method | ms per query |",
        "|---|---|",
        *(f"| {k} | {v} |" for k, v in rep["latency_ms_per_query_30_resumes"].items()),
        "",
        "## Caveat",
        "",
        f"With {ds['jds']} JDs, one ranking swap moves a metric by several points; differences of that size are not evidence that one method is better.",
        "",
    ]
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out-dir", type=Path, default=Path("results"))
    args = parser.parse_args()
    rep = run()
    args.out_dir.mkdir(parents=True, exist_ok=True)
    (args.out_dir / "eval_retrieval.json").write_text(json.dumps(rep, indent=2), encoding="utf-8")
    md = to_markdown(rep)
    (args.out_dir / "eval_retrieval.md").write_text(md, encoding="utf-8")
    print(md)


if __name__ == "__main__":
    main()
