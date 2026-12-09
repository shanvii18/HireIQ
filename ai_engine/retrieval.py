"""Hybrid retrieval: BM25 (keywords) + dense embeddings (meaning), fused by rank.

Used to compare retrieval methods in eval/run_retrieval.py and for the
recruiter's natural-language candidate search. Optional dependencies
(`pip install -r requirements-ml.txt`): fastembed (ONNX, CPU), faiss-cpu, rank-bm25.

Why each piece:
- BM25 rewards exact terms ("kubernetes") and is cheap; it misses synonyms.
- Embeddings match meaning ("container orchestration" ~ "kubernetes") but can
  blur exact skills.
- Reciprocal rank fusion (RRF) combines the two rankings without having to put
  their scores on the same scale.
"""

from __future__ import annotations

import os
from collections.abc import Sequence
from dataclasses import dataclass
from functools import lru_cache
from typing import TYPE_CHECKING, Any

import numpy as np

from ai_engine.preprocessing import preprocess

if TYPE_CHECKING:
    from numpy.typing import NDArray

DEFAULT_MODEL = "BAAI/bge-small-en-v1.5"  # 384-dim, ~67 MB ONNX, runs on CPU
RRF_K = 60  # standard constant from Cormack et al. (2009); dampens top-rank dominance


class RetrievalUnavailableError(RuntimeError):
    """The optional ML dependencies are not installed."""


def rrf(rankings: Sequence[Sequence[int]], k: int = RRF_K) -> dict[int, float]:
    """Reciprocal rank fusion: score(d) = sum over rankings of 1 / (k + rank(d)), rank from 1."""
    fused: dict[int, float] = {}
    for ranking in rankings:
        for rank, doc in enumerate(ranking, start=1):
            fused[doc] = fused.get(doc, 0.0) + 1.0 / (k + rank)
    return fused


def tokens(text: str) -> list[str]:
    """The same cleaning as TF-IDF (lowercase, stopwords, lemmas), split into words."""
    return preprocess(text).split()


@lru_cache(maxsize=1)
def _model(name: str) -> Any:
    try:
        from fastembed import TextEmbedding
    except ImportError as exc:  # pragma: no cover - depends on the environment
        raise RetrievalUnavailableError("pip install -r requirements-ml.txt") from exc
    return TextEmbedding(model_name=name)


def embed(texts: Sequence[str], model: str | None = None) -> NDArray[np.float32]:
    """L2-normalised embeddings, so a dot product is a cosine similarity."""
    name = model or os.getenv("EMBEDDING_MODEL", DEFAULT_MODEL)
    vectors = np.array(list(_model(name).embed(list(texts))), dtype=np.float32)
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    normalised: NDArray[np.float32] = (vectors / np.maximum(norms, 1e-12)).astype(np.float32)
    return normalised


@dataclass
class HybridIndex:
    """BM25 + FAISS over a fixed list of documents (ids are list positions)."""

    texts: list[str]
    bm25: Any
    faiss_index: Any

    @classmethod
    def build(cls, texts: Sequence[str], vectors: NDArray[np.float32] | None = None) -> HybridIndex:
        """Index `texts`. Pass precomputed `vectors` to skip embedding (e.g. stored ones)."""
        try:
            import faiss
            from rank_bm25 import BM25Okapi
        except ImportError as exc:  # pragma: no cover
            raise RetrievalUnavailableError("pip install -r requirements-ml.txt") from exc
        docs = list(texts)
        vecs = embed(docs) if vectors is None else vectors
        index = faiss.IndexFlatIP(vecs.shape[1])  # exact inner product: fine for thousands of docs
        index.add(vecs)
        return cls(docs, BM25Okapi([tokens(t) or [""] for t in docs]), index)

    def bm25_scores(self, query: str) -> NDArray[np.float64]:
        return np.asarray(self.bm25.get_scores(tokens(query)), dtype=np.float64)

    def dense_scores(self, query: str) -> NDArray[np.float32]:
        """Cosine similarity of the query with every document, in document order."""
        q = embed([query])
        sims, ids = self.faiss_index.search(q, len(self.texts))
        out = np.zeros(len(self.texts), dtype=np.float32)
        out[ids[0]] = sims[0]
        return out

    def search(self, query: str, k: int = 10) -> list[tuple[int, float]]:
        """Top-k (doc id, fused score), best first. Ties broken by doc id."""
        bm = self.bm25_scores(query)
        dense = self.dense_scores(query)
        by_bm25 = sorted(range(len(self.texts)), key=lambda i: (-bm[i], i))
        by_dense = sorted(range(len(self.texts)), key=lambda i: (-dense[i], i))
        fused = rrf([by_bm25, by_dense])
        return sorted(fused.items(), key=lambda kv: (-kv[1], kv[0]))[:k]
