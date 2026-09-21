"""Why does "Registered Nurse" resolve to engineering_management.em?

Hypothesis under test: resolution is deterministic (no LLM in the pick), and the
skills-ranking fallback `_rank_levels_by_skills` decides. Two of the nurse's
three skills -- communication, time_management -- are generic enough to overlap
management-level expectations, so a clinical profile scores > 0 on Engineering
Manager and 0 on everything else, which makes EM the top-ranked level by default.

Prints the full ranking and the exact skills that matched, so the answer is
evidence rather than inference.
"""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

NURSE_SKILLS = frozenset({"patient_care", "communication", "time_management"})


async def main() -> int:
    from app.db import get_pool
    from app.services.taxonomy.loader import load_taxonomy
    from app.services.taxonomy.role_level_skills_loader import (
        load_role_level_skills,
        get_level_skill_expectations,
    )
    from app.services.taxonomy import role_resolution as rr

    pool = await get_pool()
    async with pool.acquire() as conn:
        await load_taxonomy(conn)
        await load_role_level_skills(conn)

    print("=" * 78)
    print("skills-only ranking for:", sorted(NURSE_SKILLS))
    print("=" * 78)
    ranked = rr._rank_levels_by_skills(NURSE_SKILLS, years_experience=4)
    if not ranked:
        print("  <empty ranking>")
    for level, raw, rank in ranked[:10]:
        exp = get_level_skill_expectations(level.level_id) or []
        exp_keys = {e.skill_key for e in exp}
        overlap = sorted(NURSE_SKILLS & exp_keys)
        print(f"  {raw:7.3f} raw  {rank:7.3f} rank  {level.level_id}")
        print(f"        matched on: {overlap or '<none>'}  (level has {len(exp_keys)} expectations)")

    print()
    print("=" * 78)
    print("which levels list each nurse skill as an expectation?")
    print("=" * 78)
    from app.services.taxonomy.loader import get_taxonomy, get_level_by_id

    for skill in sorted(NURSE_SKILLS):
        owners = []
        for tr in get_taxonomy().get("tracks") or []:
            for lv in (tr or {}).get("levels") or []:
                lid = str((lv or {}).get("level_id") or "")
                lvl = get_level_by_id(lid)
                if lvl is None:
                    continue
                exp = get_level_skill_expectations(lid) or []
                if any(e.skill_key == skill for e in exp):
                    owners.append(lid)
        print(f"  {skill:18s} -> {owners or '<no level expects this>'}")

    print()
    print("=" * 78)
    print("full resolution of the title, through the public entry point")
    print("=" * 78)
    for title in ("Registered Nurse", "ESG Programme Manager"):
        try:
            res = rr.resolve_role_title(title, skills=tuple(NURSE_SKILLS), years_experience=4)
            print(f"  {title!r:26s} -> level_id={getattr(res, 'level_id', None)!r} "
                  f"method={getattr(res, 'method', None)!r} "
                  f"confidence={getattr(res, 'confidence', None)!r}")
        except Exception as exc:  # noqa: BLE001 - diagnostic probe
            print(f"  {title!r:26s} -> raised {type(exc).__name__}: {exc}")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
