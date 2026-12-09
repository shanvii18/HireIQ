import pytest

from ai_engine.retrieval import rrf, tokens


def test_rrf_rewards_agreement() -> None:
    # Doc 1 is 2nd, 1st, 2nd; doc 0 is 1st once but last twice. Agreement wins.
    fused = rrf([[0, 1, 2], [1, 2, 0], [2, 1, 0]], k=60)
    assert max(fused, key=lambda d: fused[d]) == 1
    assert fused[0] == pytest.approx(1 / 61 + 1 / 63 + 1 / 63)


def test_rrf_ignores_score_scale() -> None:
    assert rrf([[3, 1]]) == rrf([[3, 1]], k=60)
    assert set(rrf([[3, 1], [1]])) == {1, 3}


def test_tokens_use_tfidf_cleaning() -> None:
    assert "the" not in tokens("The engineers built the APIs")


def test_hybrid_index_finds_meaning_and_keywords() -> None:
    pytest.importorskip("fastembed")
    pytest.importorskip("faiss")
    pytest.importorskip("rank_bm25")
    from ai_engine.retrieval import HybridIndex

    docs = [
        "Deployed microservices on Kubernetes clusters with Helm",
        "Wrote watercolour tutorials for a hobby blog",
        "Analysed sales data in Excel and built pivot tables",
    ]
    index = HybridIndex.build(docs)
    assert index.search("container orchestration experience", k=1)[0][0] == 0  # meaning
    assert index.search("excel pivot tables", k=1)[0][0] == 2  # keywords
