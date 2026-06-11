#!/usr/bin/env python3
"""Backfill start_level_id / target_level_id on career_trajectories from titles."""

from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path

import asyncpg

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.services.taxonomy.loader import load_taxonomy_from_json, lookup_level  # noqa: E402


async def main() -> None:
    db_url = os.environ.get("DATABASE_URL", "").strip()
    if not db_url:
        print("DATABASE_URL required", file=sys.stderr)
        sys.exit(1)
    load_taxonomy_from_json()
    conn = await asyncpg.connect(db_url)
    try:
        rows = await conn.fetch(
            """
            SELECT trajectory_id, start_title, target_title, document
            FROM career_trajectories
            WHERE start_level_id IS NULL OR target_level_id IS NULL
            """
        )
        updated = 0
        for r in rows:
            doc = r["document"]
            if isinstance(doc, str):
                doc = json.loads(doc)
            start_title = r["start_title"] or (doc or {}).get("start_role", {}).get("title")
            target_title = r["target_title"] or (doc or {}).get("target_role", {}).get("title")
            start_lv = lookup_level(str(start_title or ""))
            target_lv = lookup_level(str(target_title or ""))
            if start_lv or target_lv:
                await conn.execute(
                    """
                    UPDATE career_trajectories
                    SET start_level_id = COALESCE($2, start_level_id),
                        target_level_id = COALESCE($3, target_level_id)
                    WHERE trajectory_id = $1
                    """,
                    r["trajectory_id"],
                    start_lv.level_id if start_lv else None,
                    target_lv.level_id if target_lv else None,
                )
                updated += 1
        print(f"backfill_trajectory_level_ids: updated={updated}")
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
