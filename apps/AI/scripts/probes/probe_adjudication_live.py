"""Does role adjudication actually fire, and does it change an answer?

The marketing and CTO scenarios do NOT exercise this: their titles resolve
unambiguously, so the gate correctly never escalates and the adjudicator is
never reached. This probe drives titles the gate DOES escalate, with real
providers, and prints the deterministic answer beside the adjudicated one.

Run twice to see the cache: the second run should make no model call.

    cd C:\\Dev\\Lyftrr\\apps\\AI
    & $python scripts/probes/probe_adjudication_live.py
"""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

# Titles chosen from the measured frozen-set escalations: a genuine 1.76-point
# near-tie, and typo variants that reach the fuzzy_medium trigger.
CASES = [
    ("Group Product Manager", ("product_management", "team_leadership", "strategic_thinking"), 10),
    ("Enginering Manager", ("team_leadership", "system_design", "stakeholder_mgmt"), 9),
    ("Senior Data Scientist", ("python", "machine_learning", "data_analysis"), 7),
]


async def main() -> int:
    from app.db import get_pool
    from app.services.taxonomy.loader import load_taxonomy
    from app.services.taxonomy.role_level_skills_loader import load_role_level_skills
    from app.services.taxonomy.role_resolution import (
        _rank_levels_by_skills,
        adjudication_request_for,
        resolve_profile_roles,
        resolve_role_with_skills,
    )
    from app.services.taxonomy.role_adjudicator import resolve_profile_roles_adjudicated
    from app.services.skills.loader import resolve_profile_skill_keys

    pool = await get_pool()
    async with pool.acquire() as conn:
        await load_taxonomy(conn)
        await load_role_level_skills(conn)

    print("=" * 96)
    print(f"{'title':26s} {'deterministic':30s} {'adjudicated':30s} escalated")
    print("=" * 96)

    for title, skills, yoe in CASES:
        det = resolve_profile_roles(title, "", skill_keys=skills, years_experience=yoe)
        det_id = det.start.level_id if det.start else None

        keys = frozenset(resolve_profile_skill_keys(skills))
        ranked = _rank_levels_by_skills(keys, years_experience=yoe)
        resolved = resolve_role_with_skills(title, skills, years_experience=yoe, is_current_leg=True)
        req = adjudication_request_for(title, ranked, resolved=resolved)

        adj = await resolve_profile_roles_adjudicated(
            title, "", skill_keys=skills, years_experience=yoe
        )
        adj_id = adj.start.level_id if adj.start else None

        mark = "" if det_id == adj_id else "   <-- CHANGED"
        print(f"{title:26s} {str(det_id):30s} {str(adj_id):30s} "
              f"{'yes (' + req.reason + ')' if req else 'no':22s}{mark}")
        if req:
            print(f"{'':26s} shortlist: {[c.level_id for c in req.candidates]}")

    print()
    print("A 'no' means the deterministic tiers were confident and NO model call was made --")
    print("that is the intended common case, not a failure.")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
