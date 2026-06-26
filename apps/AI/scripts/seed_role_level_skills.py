#!/usr/bin/env python3
"""Seed role_level_skills from taxonomy/v1/role_level_skills.json."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

import asyncpg

ROOT = Path(__file__).resolve().parents[1]
SKILLS_PATH = ROOT / "taxonomy" / "v1" / "role_level_skills.json"


async def main() -> None:
    import os

    db_url = os.environ.get("DATABASE_URL", "").strip()
    if not db_url:
        print("DATABASE_URL required", file=sys.stderr)
        sys.exit(1)
    if not SKILLS_PATH.is_file():
        print(f"role_level_skills json not found: {SKILLS_PATH}", file=sys.stderr)
        sys.exit(1)

    raw = json.loads(SKILLS_PATH.read_text(encoding="utf-8"))
    levels = raw.get("levels") or {}
    conn = await asyncpg.connect(db_url)
    try:
        for level_id, rows in levels.items():
            if not isinstance(rows, list):
                continue
            for row in rows:
                if not isinstance(row, dict):
                    continue
                skill_key = str(row.get("skill_key") or "").strip()
                if not skill_key:
                    continue
                importance = str(row.get("importance") or "core").lower()
                if importance not in ("core", "nice_to_have"):
                    importance = "core"
                min_prof = int(row.get("min_proficiency") or 1)
                await conn.execute(
                    """
                    INSERT INTO role_level_skills
                      (level_id, skill_key, importance, min_proficiency, source)
                    VALUES ($1, $2, $3, $4, 'seed')
                    ON CONFLICT (level_id, skill_key) DO UPDATE SET
                      importance = EXCLUDED.importance,
                      min_proficiency = EXCLUDED.min_proficiency,
                      source = EXCLUDED.source
                    """,
                    level_id,
                    skill_key,
                    importance,
                    max(0, min(3, min_prof)),
                )
        print("seed_role_level_skills: ok")
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
