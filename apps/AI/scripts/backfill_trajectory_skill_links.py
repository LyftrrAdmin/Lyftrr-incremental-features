"""Backfill catalog trajectory skill links from document JSONB."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, Dict, List

from app.db import get_pool
from app.services.skills.loader import lookup_skill_key

log = logging.getLogger(__name__)


def _collect_skill_strings(doc: Dict[str, Any]) -> List[tuple[str, str, str | None, int | None]]:
    rows: List[tuple[str, str, str | None, int | None]] = []
    for ctx_key in ("start_role", "target_role"):
        role = doc.get(ctx_key)
        if not isinstance(role, dict):
            continue
        for item in role.get("key_skills") or []:
            if isinstance(item, dict) and item.get("skill"):
                rows.append((ctx_key, str(item["skill"]), None, None))
    for st in doc.get("stages") or []:
        if not isinstance(st, dict):
            continue
        sn = st.get("stage_number")
        for item in st.get("skills_to_acquire") or []:
            if isinstance(item, dict) and item.get("skill_name"):
                rows.append(("stage", str(item["skill_name"]), None, sn))
    return rows


async def backfill_trajectory_skills(limit: int = 500) -> None:
    pool = await get_pool()
    async with pool.acquire() as conn:
        catalog_rows = await conn.fetch(
            """
            SELECT trajectory_id, document
            FROM career_trajectories
            ORDER BY trajectory_id
            LIMIT $1
            """,
            limit,
        )
        for row in catalog_rows:
            tid = row["trajectory_id"]
            doc = row["document"]
            if isinstance(doc, str):
                doc = json.loads(doc)
            if not isinstance(doc, dict):
                continue
            for context, raw_label, _, stage_number in _collect_skill_strings(doc):
                skill_key = lookup_skill_key(raw_label)
                await conn.execute(
                    """
                    INSERT INTO career_trajectory_skills
                      (trajectory_id, context, stage_number, skill_key, raw_skill_label)
                    VALUES ($1, $2, $3, $4, $5)
                    ON CONFLICT DO NOTHING
                    """,
                    tid,
                    context,
                    stage_number,
                    skill_key,
                    raw_label,
                )
                if skill_key is None:
                    norm = raw_label.strip().lower()
                    await conn.execute(
                        """
                        INSERT INTO skill_label_unmapped
                          (raw_label, raw_label_norm, source, trajectory_id, context)
                        VALUES ($1, $2, 'career_trajectory', $3, $4)
                        ON CONFLICT (raw_label_norm) DO UPDATE
                          SET occurrence_count = skill_label_unmapped.occurrence_count + 1,
                              updated_at = now()
                        """,
                        raw_label,
                        norm,
                        tid,
                        context,
                    )
            log.info("backfill trajectory skills tid=%s", tid)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(backfill_trajectory_skills())
