"""Cached Postgres schema probes (avoid crashing before optional migrations run)."""

from __future__ import annotations

from typing import Optional

import asyncpg

_HAS_IS_GENERATED: Optional[bool] = None


async def career_trajectories_has_is_generated(conn: asyncpg.Connection) -> bool:
    """True if ``public.career_trajectories.is_generated`` exists (migration 004)."""
    global _HAS_IS_GENERATED
    if _HAS_IS_GENERATED is not None:
        return _HAS_IS_GENERATED
    val = await conn.fetchval(
        """
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'career_trajectories'
          AND column_name = 'is_generated'
        LIMIT 1
        """
    )
    _HAS_IS_GENERATED = val is not None
    return _HAS_IS_GENERATED


def reset_career_trajectories_schema_cache() -> None:
    """For tests or after migrations applied without process restart."""
    global _HAS_IS_GENERATED
    _HAS_IS_GENERATED = None
