"""Seed role_level_skills from catalog target/start role key_skills where missing."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, Dict

from app.db import get_pool
from app.services.skills.loader import load_skills, lookup_skill_key
from app.services.taxonomy.loader import get_level_by_id, load_taxonomy, lookup_level

log = logging.getLogger(__name__)


def _proficiency_to_int(value: str | None) -> int:
    if not value:
        return 2
    norm = value.lower()
    if "entry" in norm or "basic" in norm:
        return 1
    if "advanced" in norm or "expert" in norm:
        return 3
    return 2


async def backfill_role_level_skills_from_catalog(limit: int = 500) -> None:
    pool = await get_pool()
    async with pool.acquire() as conn:
        await load_taxonomy(conn)
        await load_skills(conn)
        rows = await conn.fetch(
            """
            SELECT trajectory_id, document, start_level_id, target_level_id
            FROM career_trajectories
            ORDER BY trajectory_id
            LIMIT $1
            """,
            limit,
        )
        for row in rows:
            doc = row["document"]
            if isinstance(doc, str):
                doc = json.loads(doc)
            if not isinstance(doc, dict):
                continue
            for ctx_key, level_id_col in (
                ("start_role", "start_level_id"),
                ("target_role", "target_level_id"),
            ):
                level_id = row[level_id_col]
                role = doc.get(ctx_key)
                if not isinstance(role, dict):
                    continue
                if not level_id:
                    title = str(role.get("title") or "")
                    lv = lookup_level(title)
                    level_id = lv.level_id if lv else None
                if not level_id or get_level_by_id(str(level_id)) is None:
                    continue
                for item in role.get("key_skills") or []:
                    if not isinstance(item, dict):
                        continue
                    raw = str(item.get("skill") or "")
                    skill_key = lookup_skill_key(raw)
                    if not skill_key:
                        continue
                    importance = "core" if str(item.get("importance", "")).lower() == "core" else "nice_to_have"
                    min_prof = _proficiency_to_int(str(item.get("proficiency_level") or ""))
                    await conn.execute(
                        """
                        INSERT INTO role_level_skills
                          (level_id, skill_key, importance, min_proficiency, source)
                        VALUES ($1, $2, $3, $4, 'catalog_backfill')
                        ON CONFLICT (level_id, skill_key) DO NOTHING
                        """,
                        level_id,
                        skill_key,
                        importance,
                        min_prof,
                    )
            log.info("promoted skills for trajectory_id=%s", row["trajectory_id"])


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(backfill_role_level_skills_from_catalog())
