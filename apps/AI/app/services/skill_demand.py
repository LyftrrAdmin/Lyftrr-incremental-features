"""Real skill-demand signal, shared with the backend's Connect "Skills in
Demand" panel (``backend/src/services/skills-demand.service.ts``).

Both read the same ``skill_search_events`` table — one row per (Connect
search x skill key) pair, logged whenever a Riser's relevance-sorted Connect
search has a non-empty needed-skills set. Per that table's own schema
comment: "real, catalog-backed demand signal, not a data-source fabrication,
since there's no structured skill-tag filter to count instead." This module
must not invent or estimate demand — an empty result means "no signal for
these skills," not zero demand, and callers must treat it that way.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Dict, List

from ..db import get_pool

# Same trailing window as skills-demand.service.ts's DEMAND_WINDOW_DAYS.
DEMAND_WINDOW_DAYS = 30


async def fetch_skill_demand(skill_keys: List[str]) -> Dict[str, int]:
    """search_count per skill_key over the trailing window, scoped to ``skill_keys``.

    Mirrors ``getSkillsInDemand`` in skills-demand.service.ts (same table,
    same window, same ``count(*)`` grouping) but filters to the given keys
    instead of returning a platform-wide top-N, since callers here already
    know which skills matter for one trajectory.
    """
    keys = sorted({k.strip() for k in skill_keys if k and k.strip()})
    if not keys:
        return {}

    window_start = datetime.now(timezone.utc) - timedelta(days=DEMAND_WINDOW_DAYS)
    pool = await get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """
            SELECT skill_key, count(*) AS search_count
            FROM skill_search_events
            WHERE skill_key = ANY($1::text[]) AND searched_at >= $2
            GROUP BY skill_key
            """,
            keys,
            window_start,
        )
    return {str(r["skill_key"]): int(r["search_count"]) for r in rows}
