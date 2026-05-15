"""Dense ANN over ``career_trajectories.embedding`` using pgvector + HNSW.

Product metric: **cosine distance** — SQL operator ``<=>``, index opclass
``vector_cosine_ops`` (see ``../../../../infra/sql/005_career_trajectories_embedding_hnsw.sql``).
"""

from __future__ import annotations

from typing import Any, List

import asyncpg

from ..config import effective_embedding_dimension
from .embedding_vector import assert_embedding_width, format_vector_param


async def fetch_nearest_trajectory_ids_by_embedding(
    conn: asyncpg.Connection,
    query_embedding: List[float],
    *,
    limit: int,
) -> List[dict[str, Any]]:
    """
    Return trajectory ids ordered by increasing cosine distance (best first).

    Requires non-null ``embedding`` rows and HNSW index for performance at scale.
    """
    assert_embedding_width(query_embedding)
    lit = format_vector_param(query_embedding)
    rows = await conn.fetch(
        """
        SELECT trajectory_id,
               embedding <=> $1::vector AS cosine_distance
        FROM career_trajectories
        WHERE embedding IS NOT NULL
        ORDER BY embedding <=> $1::vector
        LIMIT $2
        """,
        lit,
        limit,
    )
    return [
        {"trajectory_id": r["trajectory_id"], "cosine_distance": float(r["cosine_distance"])}
        for r in rows
    ]
