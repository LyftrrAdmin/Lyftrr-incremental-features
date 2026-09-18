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
import json
import logging

from app.db import close_pool, get_pool
from app.services.taxonomy.loader import load_taxonomy, lookup_level


def resolve_row_level_ids(
    start_title: str | None,
    target_title: str | None,
) -> tuple[str | None, str | None]:
    """Resolve a catalog row's titles to level ids. None where unknown."""
    start = lookup_level(start_title.strip()) if start_title else None
    target = lookup_level(target_title.strip()) if target_title else None
    return (
        start.level_id if start is not None else None,
        target.level_id if target is not None else None,
    )


def _document_title(document: dict | str | None, key: str) -> str | None:
    """Pull `<key>.title` out of a trajectory's `document` JSONB payload.

    `document` may arrive as a dict (already decoded) or as a JSON string
    (asyncpg does not auto-decode jsonb columns unless a codec is set), so
    both shapes are handled here.
    """
    if isinstance(document, str):
        try:
            document = json.loads(document)
        except (TypeError, ValueError):
            return None
    if not isinstance(document, dict):
        return None
    return (document.get(key) or {}).get("title")


def resolve_row_titles(
    start_title: str | None,
    target_title: str | None,
    document: dict | str | None,
) -> tuple[str | None, str | None]:
    """Coalesce column titles with document-embedded titles.

    Seeded rows (see `seed_trajectories.py`) only populate `document`, never
    the `start_title` / `target_title` columns, so the column value must fall
    back to `document.start_role.title` / `document.target_role.title`.
    """
    resolved_start = start_title or _document_title(document, "start_role")
    resolved_target = target_title or _document_title(document, "target_role")
    return resolved_start, resolved_target


async def run(apply: bool) -> int:
    pool = await get_pool()
    async with pool.acquire() as conn:
        await load_taxonomy(conn)
        rows = await conn.fetch(
            """
            SELECT trajectory_id, start_title, target_title,
                   start_level_id, target_level_id, document
              FROM career_trajectories
             WHERE start_level_id IS NULL OR target_level_id IS NULL
            """
        )
        resolved = 0
        partial = 0
        unresolved: list[str] = []
        for r in rows:
            start_title, target_title = resolve_row_titles(
                r["start_title"], r["target_title"], r["document"]
            )
            new_start_id, new_target_id = resolve_row_level_ids(
                start_title, target_title
            )
            start_is_new = bool(new_start_id) and not r["start_level_id"]
            target_is_new = bool(new_target_id) and not r["target_level_id"]
            start_id = new_start_id or r["start_level_id"]
            target_id = new_target_id or r["target_level_id"]
            if start_is_new and target_is_new:
                resolved += 1
            elif start_is_new or target_is_new:
                partial += 1
            else:
                if not (start_id and target_id):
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
    return asyncio.run(_run_and_close(args.apply))


async def _run_and_close(apply: bool) -> int:
    try:
        return await run(apply)
    finally:
        await close_pool()


if __name__ == "__main__":
    raise SystemExit(main())
