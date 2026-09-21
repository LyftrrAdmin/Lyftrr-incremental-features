"""Dense ANN over ``career_trajectories.embedding`` using pgvector + HNSW.

Product metric: **cosine distance** — SQL operator ``<=>``, index opclass
``vector_cosine_ops`` (see ``../../../../infra/sql/005_career_trajectories_embedding_hnsw.sql``).
"""

from __future__ import annotations

from typing import Any, Dict, List, Sequence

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


async def fetch_trajectory_similarity_by_ids(
    conn: asyncpg.Connection,
    query_embedding: List[float],
    trajectory_ids: Sequence[str],
) -> Dict[str, float]:
    """Cosine similarity (0–100) to ``query_embedding`` for specific rows.

    The ANN helper above answers "what are the nearest rows?", which is the
    wrong question for the fit leg: the candidate set is already fixed by
    retrieval and movement filtering, and a candidate outside the ANN window
    would silently get no fit leg at all rather than a low one. This asks the
    similarity of exactly the rows being scored.

    Rows with a NULL ``embedding`` are simply absent from the result: the fit
    leg is then ``None`` for them and drops out of the blend, which is the
    correct treatment of missing evidence.
    """
    ids = [str(t) for t in trajectory_ids if str(t or "").strip()]
    if not ids:
        return {}
    assert_embedding_width(query_embedding)
    lit = format_vector_param(query_embedding)
    rows = await conn.fetch(
        """
        SELECT trajectory_id,
               embedding <=> $1::vector AS cosine_distance
        FROM career_trajectories
        WHERE embedding IS NOT NULL
          AND trajectory_id::text = ANY($2::text[])
        """,
        lit,
        ids,
    )
    out: Dict[str, float] = {}
    for r in rows:
        sim = max(0.0, min(1.0, 1.0 - float(r["cosine_distance"])))
        out[str(r["trajectory_id"])] = 100.0 * sim
    return out
