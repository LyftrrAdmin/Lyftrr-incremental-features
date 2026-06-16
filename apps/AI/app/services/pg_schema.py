"""Cached Postgres schema probes (avoid crashing before optional migrations run)."""

from __future__ import annotations

from typing import Optional

import asyncpg

_HAS_IS_GENERATED: Optional[bool] = None
_HAS_LEVEL_IDS: Optional[bool] = None
_HAS_SPARSE_EMBEDDING: Optional[bool] = None


async def _column_exists(
    conn: asyncpg.Connection,
    column_name: str,
) -> bool:
    val = await conn.fetchval(
        """
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'career_trajectories'
          AND column_name = $1
        LIMIT 1
        """,
        column_name,
    )
    return val is not None


async def career_trajectories_has_is_generated(conn: asyncpg.Connection) -> bool:
    """True if ``public.career_trajectories.is_generated`` exists (migration 004)."""
    global _HAS_IS_GENERATED
    if _HAS_IS_GENERATED is not None:
        return _HAS_IS_GENERATED
    _HAS_IS_GENERATED = await _column_exists(conn, "is_generated")
    return _HAS_IS_GENERATED


async def career_trajectories_has_level_ids(conn: asyncpg.Connection) -> bool:
    """True if start_level_id / target_level_id exist (migration 006)."""
    global _HAS_LEVEL_IDS
    if _HAS_LEVEL_IDS is not None:
        return _HAS_LEVEL_IDS
    start_ok = await _column_exists(conn, "start_level_id")
    target_ok = await _column_exists(conn, "target_level_id")
    _HAS_LEVEL_IDS = start_ok and target_ok
    return _HAS_LEVEL_IDS


async def career_trajectories_has_sparse_embedding(conn: asyncpg.Connection) -> bool:
    """True if sparse_embedding sparsevec column exists (migration 007)."""
    global _HAS_SPARSE_EMBEDDING
    if _HAS_SPARSE_EMBEDDING is not None:
        return _HAS_SPARSE_EMBEDDING
    _HAS_SPARSE_EMBEDDING = await _column_exists(conn, "sparse_embedding")
    return _HAS_SPARSE_EMBEDDING


def reset_career_trajectories_schema_cache() -> None:
    """For tests or after migrations applied without process restart."""
    global _HAS_IS_GENERATED, _HAS_LEVEL_IDS, _HAS_SPARSE_EMBEDDING
    _HAS_IS_GENERATED = None
    _HAS_LEVEL_IDS = None
    _HAS_SPARSE_EMBEDDING = None
