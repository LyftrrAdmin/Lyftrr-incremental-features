"""Backfill career_trajectories.start_level_id / target_level_id from titles.

Resolution only -- never guesses. A title the taxonomy does not know stays NULL
and is reported, so the gap is visible rather than papered over with a wrong
level that would then pass the identity join silently.

Usage:
    python -m scripts.backfill_trajectory_level_ids           # report only
    python -m scripts.backfill_trajectory_level_ids --apply   # write
"""

from __future__ import annotations

import argparse
import asyncio
import logging
from typing import Optional, Tuple

from app.db import get_pool
from app.services.taxonomy.loader import load_taxonomy, lookup_level

log = logging.getLogger("scripts.backfill_trajectory_level_ids")


def resolve_row_level_ids(
    start_title: Optional[str],
    target_title: Optional[str],
) -> Tuple[Optional[str], Optional[str]]:
    """Resolve a catalog row's titles to level ids. None where unknown."""
    start = lookup_level((start_title or "").strip()) if start_title else None
    target = lookup_level((target_title or "").strip()) if target_title else None
    return (
        start.level_id if start is not None else None,
        target.level_id if target is not None else None,
    )


async def run(apply: bool) -> int:
    pool = await get_pool()
    async with pool.acquire() as conn:
        await load_taxonomy(conn)
        rows = await conn.fetch(
            """
            SELECT trajectory_id, start_title, target_title,
                   start_level_id, target_level_id
              FROM career_trajectories
             WHERE start_level_id IS NULL OR target_level_id IS NULL
            """
        )
        resolved = 0
        partial = 0
        unresolved: list[str] = []
        for r in rows:
            start_id, target_id = resolve_row_level_ids(
                r["start_title"], r["target_title"]
            )
            start_id = start_id or r["start_level_id"]
            target_id = target_id or r["target_level_id"]
            if start_id and target_id:
                resolved += 1
            elif start_id or target_id:
                partial += 1
            else:
                unresolved.append(str(r["trajectory_id"]))
                continue
            if apply:
                await conn.execute(
                    """
                    UPDATE career_trajectories
                       SET start_level_id = COALESCE($2, start_level_id),
                           target_level_id = COALESCE($3, target_level_id)
                     WHERE trajectory_id = $1
                    """,
                    r["trajectory_id"],
                    start_id,
                    target_id,
                )
        print(f"candidates      : {len(rows)}")
        print(f"both legs       : {resolved}")
        print(f"one leg only    : {partial}")
        print(f"neither leg     : {len(unresolved)}")
        if unresolved:
            print("unresolved trajectory_ids (first 50):")
            for tid in unresolved[:50]:
                print(f"  {tid}")
        print("APPLIED" if apply else "DRY RUN — re-run with --apply to write")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="write changes")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    return asyncio.run(run(args.apply))


if __name__ == "__main__":
    raise SystemExit(main())
