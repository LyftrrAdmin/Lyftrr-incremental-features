"""Tests for RRF hybrid merge."""

from __future__ import annotations

from app.services.hybrid_retrieve import rrf_merge, sort_ids_by_rrf


def test_rrf_prefers_both_lists() -> None:
    scores = rrf_merge(
        [
            ("lexical", ["a", "b", "c"]),
            ("dense", ["b", "a", "d"]),
        ],
        k=60,
    )
    order = sort_ids_by_rrf(scores)
    assert order[0] in ("a", "b")
    assert "d" in order


def test_rrf_dense_only_still_ranks() -> None:
    scores = rrf_merge([("dense", ["x", "y"])], k=60)
    assert sort_ids_by_rrf(scores) == ["x", "y"]


def test_rrf_sparse_weight_boosts_third_leg() -> None:
    scores = rrf_merge(
        [
            ("lexical", ["a", "b"]),
            ("dense", ["b", "c"]),
            ("sparse", ["c", "a"]),
        ],
        k=60,
        weights={"sparse": 3.0, "lexical": 1.0, "dense": 1.0},
    )
    order = sort_ids_by_rrf(scores)
    assert order[0] == "c"
