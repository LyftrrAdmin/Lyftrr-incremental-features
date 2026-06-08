"""Sparse vector ANN retrieval over career_trajectories.sparse_embedding."""

from __future__ import annotations

import logging
from typing import Any, Dict, List

import asyncpg

from .pg_schema import career_trajectories_has_sparse_embedding
from .splade_embed import format_sparsevec_literal

log = logging.getLogger("app.sparse_retrieval")


async def fetch_nearest_by_sparse_embedding(
    conn: asyncpg.Connection,
    query_weights: Dict[int, float],
    *,
    limit: int = 10,
) -> List[Any]:
    if not query_weights:
        return []
    if not await career_trajectories_has_sparse_embedding(conn):
        return []
    lit = format_sparsevec_literal(query_weights)
    rows = await conn.fetch(
        """
        SELECT trajectory_id,
               sparse_embedding <=> $1::sparsevec AS cosine_distance
        FROM career_trajectories
        WHERE sparse_embedding IS NOT NULL
        ORDER BY sparse_embedding <=> $1::sparsevec
        LIMIT $2
        """,
        lit,
        max(1, int(limit)),
    )
    return list(rows)
