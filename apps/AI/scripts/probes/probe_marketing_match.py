"""End-to-end probe of the reported bug: Marketing Analyst -> Marketing Manager, 2 years.

Runs the real BFF retrieval path against the live local database and prints what
survives each stage, so the filtering decision is visible rather than inferred.
"""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))


async def main() -> int:
    from app.db import get_pool
    from app.services.bff_trajectory_catalog import (
        ProfileFields,
        resolve_roles_for_profile,
        retrieve_merged_paths_with_context,
        score_trajectory_dual_fit,
    )
    from app.services.movement_classify import (
        classify_movement,
        level_seniority,
        movement_to_transition_type,
    )
    from app.services.taxonomy.loader import load_taxonomy
    from app.services.taxonomy.role_level_skills_loader import load_role_level_skills

    pool = await get_pool()
    async with pool.acquire() as conn:
        await load_taxonomy(conn)
        await load_role_level_skills(conn)

    profile = ProfileFields(
        current_role="Marketing Analyst",
        target_role="Marketing Manager",
        years_experience=3,
        skills=("data_analysis", "excel", "communication"),
        industry="Marketing",
        target_timeline="2 years",
    )

    roles = resolve_roles_for_profile(profile)
    print("=" * 74)
    print("REQUEST: Marketing Analyst -> Marketing Manager, 2 years")
    print("=" * 74)
    for leg, lv in (("start ", roles.start), ("target", roles.target)):
        if lv is None:
            print(f"  {leg}: UNRESOLVED")
        else:
            print(
                f"  {leg}: {lv.level_id}  ordinal={lv.ordinal}  "
                f"seniority_rank={level_seniority(lv)}  synthetic={lv.is_synthetic}"
            )
    mov = classify_movement(roles.start, roles.target)
    print(f"  movement={mov.value}  transition_type={movement_to_transition_type(mov, roles)}")
    print()

    result = await retrieve_merged_paths_with_context(profile)
    print(f"SURVIVING CANDIDATES ({len(result.items)}):")
    if not result.items:
        print("  (none) -> routes to LLM generation")
    for item, fit in result.items:
        print(f"  {fit:5.1f}%  {item.trajectory_id:28s} {item.title}")
    print()
    print(f"REJECTED (near-miss titles passed to generation) ({len(result.near_miss_titles)}):")
    for t in result.near_miss_titles:
        print(f"         {t}")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
