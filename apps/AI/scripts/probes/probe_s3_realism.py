"""One diagnostic run of S3 (Junior SWE -> CTO in 2 years) BEFORE the taxonomy change.

Captures which of three outcomes the realism check currently hits:
  A) nearer goal derived deterministically from the taxonomy
  B) nearer goal filled only by the Exa web-search path (reflexion-gated)
  C) no nearer goal at all -- the gap the three red aspiration_realism tests describe

This determines how the tier-2 LLM realism fallback should be scoped, so it is
worth one live run before CTO is added to the taxonomy and the conditions change.
"""

import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))


async def main() -> int:
    from app.db import get_pool
    from app.services.bff_trajectory_catalog import (
        ProfileFields,
        generate_paths_payload_for_profile,
        resolve_roles_for_profile,
    )
    from app.services.aspiration_realism import assess_aspiration_realism
    from app.services.taxonomy.loader import load_taxonomy
    from app.services.taxonomy.role_level_skills_loader import load_role_level_skills

    pool = await get_pool()
    async with pool.acquire() as conn:
        await load_taxonomy(conn)
        await load_role_level_skills(conn)

    profile = ProfileFields(
        current_role="Junior Software Engineer",
        target_role="Chief Technology Officer",
        years_experience=1,
        skills=("python", "javascript"),
        industry="Technology",
        target_timeline="2 years",
    )

    roles = resolve_roles_for_profile(profile)
    print("=" * 74)
    print("S3  Junior Software Engineer -> Chief Technology Officer, 2 years")
    print("=" * 74)
    print(f"  start  resolved : {roles.start.level_id if roles.start else 'None (UNRESOLVED)'}")
    print(f"  target resolved : {roles.target.level_id if roles.target else 'None (UNRESOLVED)'}")
    print()

    # Tier-1 only: reflexion's web-search fill does NOT run inside this call.
    rc_raw = assess_aspiration_realism(profile, catalog_items=[])
    print("--- realityCheck from the DETERMINISTIC path alone (no reflexion) ---")
    for k in ("requiresRealityCheck", "aspirationRealismScore", "realisticNearestStep",
              "edgeScenario", "typicalTimelineLabel", "selectedTimeline"):
        print(f"  {k:26s} {rc_raw.get(k)!r}")
    print(f"  {'suggestedNearTermTargets':26s} {json.dumps(rc_raw.get('suggestedNearTermTargets'))}")
    print()

    # Full production path: cards + realityCheck + reflexion (Exa fill included).
    payload = await generate_paths_payload_for_profile(profile)
    rc = payload.get("realityCheck") or {}
    print("--- realityCheck AFTER the full path incl. reflexion + Exa ---")
    for k in ("requiresRealityCheck", "aspirationRealismScore", "realisticNearestStep",
              "edgeScenario", "typicalTimelineLabel"):
        print(f"  {k:26s} {rc.get(k)!r}")
    print(f"  {'suggestedNearTermTargets':26s} {json.dumps(rc.get('suggestedNearTermTargets'))}")
    print()
    print("--- cards the Riser would see ---")
    for c in payload.get("paths") or []:
        best = " [BEST]" if c.get("isBestMatch") else ""
        print(f"  {c.get('matchScorePct')}%  {c.get('pathName')}{best}")
        print(f"        timeline={c.get('timelineLabel')!r} effort={c.get('effortLevel')!r} "
              f"tier={c.get('matchTier')!r}")
        print(f"        why: {str(c.get('whyThisPath'))[:120]}")

    print()
    before = rc_raw.get("realisticNearestStep")
    after = rc.get("realisticNearestStep")
    placeholder = {None, "", "N/A", "your next role", "a nearer role on this track"}
    if after not in placeholder and before not in placeholder:
        print("OUTCOME A: derived deterministically from the taxonomy")
    elif after not in placeholder and before in placeholder:
        print("OUTCOME B: filled ONLY by the reflexion/Exa path")
    else:
        print("OUTCOME C: no usable nearer goal from either path")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
