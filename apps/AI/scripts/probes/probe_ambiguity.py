"""Where does resolution decide a CLOSE call with no arbitration?

The nurse case was "no evidence, confident answer" and is now guarded. This
probes the other failure the guard does not touch: several plausible candidates,
one picked by a hair. For each title it prints the resolved level and the top
candidates with their margins, so a decision taken on a 1-2 point gap is visible
as such rather than as a confident answer.
"""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

CASES = [
    ("Engineering Manager", ("team_leadership", "system_design", "stakeholder_mgmt"), 9),
    ("Product Manager", ("product_management", "stakeholder_mgmt", "analytics_thinking"), 6),
    ("Technical Program Manager", ("project_management", "stakeholder_mgmt", "system_design"), 8),
    ("Delivery Manager", ("project_management", "stakeholder_mgmt", "team_leadership"), 7),
    ("Engineering Program Manager", ("project_management", "system_design", "team_leadership"), 8),
    ("Product Engineer", ("python", "system_design", "product_management"), 5),
    ("Solutions Architect", ("system_design", "api_design", "stakeholder_mgmt"), 10),
    ("Data Manager", ("data_analysis", "sql", "team_leadership"), 7),
    ("Group Product Manager", ("product_management", "team_leadership", "strategic_thinking"), 10),
    ("Head of Engineering", ("team_leadership", "strategic_thinking", "system_design"), 12),
]


async def main() -> int:
    from app.db import get_pool
    from app.services.taxonomy.loader import load_taxonomy
    from app.services.taxonomy.role_level_skills_loader import load_role_level_skills
    from app.services.taxonomy.role_resolution import (
        _rank_levels_by_skills,
        resolve_role_with_skills,
    )
    from app.services.skills.loader import resolve_profile_skill_keys

    pool = await get_pool()
    async with pool.acquire() as conn:
        await load_taxonomy(conn)
        await load_role_level_skills(conn)

    print(f"{'title':30s} {'resolved':34s} {'method':17s} {'conf':7s} margin")
    print("=" * 104)
    close_calls = []
    for title, skills, yoe in CASES:
        res = resolve_role_with_skills(title, skills, years_experience=yoe, is_current_leg=True)
        lid = getattr(getattr(res, "level", None), "level_id", None)
        method = getattr(res, "method", None)
        conf = getattr(res, "confidence", None)

        ranked = _rank_levels_by_skills(
            frozenset(resolve_profile_skill_keys(skills)), years_experience=yoe
        )
        margin = None
        if len(ranked) >= 2:
            margin = ranked[0][1] - ranked[1][1]

        flag = ""
        if margin is not None and margin < 5.0:
            flag = "  <-- CLOSE"
            close_calls.append((title, margin, ranked[0][0].level_id, ranked[1][0].level_id))
        print(
            f"{title:30s} {str(lid):34s} {str(method):17s} {str(conf):7s} "
            f"{'n/a' if margin is None else f'{margin:6.2f}'}{flag}"
        )
        for lvl, raw, _ in ranked[:3]:
            print(f"{'':30s}   {raw:7.3f}  {lvl.level_id}")

    print()
    print("=" * 104)
    print(f"{len(close_calls)} of {len(CASES)} decided on a margin under 5 points:")
    for title, margin, win, runner in close_calls:
        print(f"  {title:30s} {margin:5.2f}  {win}  over  {runner}")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
