#!/usr/bin/env python3
"""Seed role_tracks, role_levels, role_aliases from taxonomy/v1/taxonomy.json."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

import asyncpg

ROOT = Path(__file__).resolve().parents[1]
TAXONOMY_PATH = ROOT / "taxonomy" / "v1" / "taxonomy.json"


def _normalize(alias: str) -> str:
    import re

    s = (alias or "").lower().strip()
    return re.sub(r"[^a-z0-9]+", "", s)


async def main() -> None:
    import os

    db_url = os.environ.get("DATABASE_URL", "").strip()
    if not db_url:
        print("DATABASE_URL required", file=sys.stderr)
        sys.exit(1)
    raw = json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))
    conn = await asyncpg.connect(db_url)
    try:
        for tr in raw.get("tracks") or []:
            await conn.execute(
                """
                INSERT INTO role_tracks (track_id, display_name, industry, function)
                VALUES ($1, $2, $3, $4)
                ON CONFLICT (track_id) DO UPDATE SET
                  display_name = EXCLUDED.display_name,
                  industry = EXCLUDED.industry,
                  function = EXCLUDED.function
                """,
                tr["track_id"],
                tr["display_name"],
                tr.get("industry"),
                tr.get("function"),
            )
            for lv in tr.get("levels") or []:
                await conn.execute(
                    """
                    INSERT INTO role_levels (level_id, track_id, ordinal, canonical_title)
                    VALUES ($1, $2, $3, $4)
                    ON CONFLICT (level_id) DO UPDATE SET
                      track_id = EXCLUDED.track_id,
                      ordinal = EXCLUDED.ordinal,
                      canonical_title = EXCLUDED.canonical_title
                    """,
                    lv["level_id"],
                    tr["track_id"],
                    int(lv["ordinal"]),
                    lv["canonical_title"],
                )
                aliases = [lv["canonical_title"], *(lv.get("aliases") or [])]
                seen: set[str] = set()
                for alias in aliases:
                    norm = _normalize(alias)
                    if not norm or norm in seen:
                        continue
                    seen.add(norm)
                    await conn.execute(
                        """
                        INSERT INTO role_aliases (level_id, alias, alias_normalized, source)
                        VALUES ($1, $2, $3, 'seed')
                        ON CONFLICT (level_id, alias_normalized) DO NOTHING
                        """,
                        lv["level_id"],
                        alias,
                        norm,
                    )
        # Stamp the revision this database was seeded from, so a resolved level
        # can be attributed to a taxonomy version instead of to "postgres".
        await conn.execute(
            """
            INSERT INTO role_taxonomy_meta (key, value, updated_at)
            VALUES ('version', $1, now())
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
            """,
            str(raw.get("version") or "unknown"),
        )
        print(f"seed_role_taxonomy: ok version={raw.get('version')}")
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
