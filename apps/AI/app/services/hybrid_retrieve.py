"""Reciprocal Rank Fusion for hybrid lexical + dense (+ optional sparse) retrieval."""

from __future__ import annotations

import logging
from typing import Dict, Iterable, List, Tuple

from ..config import get_settings
from ..observability import emit_json

log = logging.getLogger("app.hybrid_retrieve")


def rrf_merge(
    ranked_lists: Iterable[Tuple[str, List[str]]],
    *,
    k: int | None = None,
    weights: dict[str, float] | None = None,
) -> Dict[str, float]:
    """
    Merge multiple ranked id lists using RRF.

    ``ranked_lists``: iterable of (leg_name, [trajectory_id, ...]) best-first.
    Returns trajectory_id -> fused score (higher is better).
    """
    settings = get_settings()
    rk = k if k is not None else settings.retrieval_rrf_k
    default_weights = {
        "lexical": settings.lexical_rrf_weight,
        "dense": settings.dense_rrf_weight,
        "sparse": settings.splade_rrf_weight,
    }
    scores: Dict[str, float] = {}
    leg_counts: Dict[str, int] = {}
    for leg_name, ids in ranked_lists:
        leg_counts[leg_name] = len(ids)
        w = (weights or {}).get(leg_name, default_weights.get(leg_name, 1.0))
        for rank, tid in enumerate(ids, start=1):
            scores[tid] = scores.get(tid, 0.0) + w * (1.0 / (rk + rank))
    emit_json(
        log,
        logging.DEBUG,
        "hybrid.rrf",
        leg_counts=leg_counts,
        unique_ids=len(scores),
        rrf_k=rk,
    )
    return scores


def sort_ids_by_rrf(scores: Dict[str, float]) -> List[str]:
    return sorted(scores.keys(), key=lambda tid: (-scores[tid], tid))
