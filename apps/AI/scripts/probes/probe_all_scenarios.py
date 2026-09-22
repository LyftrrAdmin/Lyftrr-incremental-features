"""Run every trajectory scenario end to end and print what a Riser would see.

This is the acceptance harness for the trajectory matching work. It drives the
production path (`generate_paths_payload_for_profile`) with REAL providers and
prints the rendered card fields rather than internal diagnostics, because the
question it answers is "would this person be well served by this screen", which
a mocked unit test cannot.

    cd C:\\Dev\\Lyftrr\\apps\\AI
    & $python scripts/probes/probe_all_scenarios.py

Optional: `--runs N` repeats each scenario to expose instability (default 1).

BEFORE A CLEAN RUN, clear the caches that would otherwise replay earlier
answers instead of exercising the code:

    DELETE FROM aspiration_realism_verdict;         -- realism verdicts, by shape
    DELETE FROM role_resolution_adjudication;       -- adjudication verdicts

Leaving them populated is not wrong -- it is what production steady-state looks
like -- but a before/after comparison against a populated cache measures the
cache, not the change.

Generated catalog rows (`traj_gen_*`) accumulate from earlier runs and are
retrieved by later, unrelated queries. A nurse->banker row once surfaced at
46.2% for a MARKETING query. Purge them for a clean measurement:

    DELETE FROM career_trajectories WHERE trajectory_id LIKE 'traj_gen%';
"""

import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

SCENARIOS = [
    ("S1", "the originally reported bug; realistic",
     "Marketing Analyst", "Marketing Manager", "2 years", 3,
     ("marketing_analytics", "campaign_management", "communication"), "Marketing"),
    ("S2", "overshoot; the two CMO rows must not be carded",
     "Marketing Analyst", "Chief Marketing Officer", "2 years", 3,
     ("marketing_analytics", "campaign_management", "communication"), "Marketing"),
    ("S3", "unrealistic + re-target to a nearer goal",
     "Junior Software Engineer", "Chief Technology Officer", "2 years", 1,
     ("python", "javascript"), "Technology"),
    ("S4", "role the taxonomy cannot place -> generation path",
     "Sustainability Reporting Analyst", "ESG Programme Manager", "3 years", 5,
     ("sustainability_reporting", "data_analysis", "stakeholder_mgmt"), "Energy"),
    ("S5", "BOTH legs unresolved + implausible; used to score 42 and never fire",
     "Registered Nurse", "Investment Banker", "2 years", 4,
     ("patient_care", "communication", "time_management"), "Healthcare"),
    ("S6", "cross-track (HORIZONTAL) move; realistic",
     "Software Engineer", "Product Manager", "3 years", 4,
     ("python", "system_design", "stakeholder_mgmt"), "Technology"),
]


def _fmt_card(c: dict) -> str:
    best = "  [BEST]" if c.get("isBestMatch") else ""
    why = str(c.get("whyThisPath") or "")[:88]
    return (
        f"    {str(c.get('matchScorePct')):>5}%  {c.get('pathName')}{best}\n"
        f"           timeline={c.get('timelineLabel')!r}  effort={c.get('effortLevel')!r}  "
        f"tier={c.get('matchTier')!r}\n"
        f"           why: {why}"
    )


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=1)
    ap.add_argument("--only", default="", help="comma-separated scenario ids, e.g. S1,S3")
    args = ap.parse_args()

    from app.db import get_pool
    from app.services.bff_trajectory_catalog import (
        ProfileFields,
        generate_paths_payload_for_profile,
    )
    from app.services.taxonomy.loader import load_taxonomy
    from app.services.taxonomy.role_level_skills_loader import load_role_level_skills

    pool = await get_pool()
    async with pool.acquire() as conn:
        await load_taxonomy(conn)
        await load_role_level_skills(conn)

    wanted = {s.strip() for s in args.only.split(",") if s.strip()}

    for sid, intent, cur, tgt, timeline, yoe, skills, industry in SCENARIOS:
        if wanted and sid not in wanted:
            continue
        print()
        print("=" * 100)
        print(f"{sid}  {cur} -> {tgt}, {timeline}  ({yoe} yrs exp, {industry})")
        print(f"     probes: {intent}")
        print(f"     skills: {', '.join(skills)}")
        print("=" * 100)

        for run in range(1, args.runs + 1):
            profile = ProfileFields(
                current_role=cur,
                target_role=tgt,
                years_experience=yoe,
                skills=skills,
                industry=industry,
                target_timeline=timeline,
            )
            try:
                payload = await generate_paths_payload_for_profile(profile)
            except Exception as exc:  # noqa: BLE001 - diagnostic harness
                print(f"  run {run}: RAISED {type(exc).__name__}: {exc}")
                continue

            cards = payload.get("paths") or []
            rc = payload.get("realityCheck") or {}
            print(f"  --- run {run} of {args.runs}: {len(cards)} card(s) ---")
            for c in cards:
                print(_fmt_card(c))
            if rc.get("requiresRealityCheck"):
                print(f"    REALITY CHECK  headline={rc.get('headline')!r}")
                print(f"       nearest step : {rc.get('realisticNearestStep')!r} "
                      f"(resolved={rc.get('nearerStepResolved')})")
                print(f"       caption      : {rc.get('realisticNearestStepCaption')!r}")
                print(f"       typical      : {rc.get('typicalTimelineLabel')!r}   "
                      f"score={rc.get('aspirationRealismScore')!r}   "
                      f"decidedBy={rc.get('realismDecidedBy')!r}")
                for t in rc.get("suggestedNearTermTargets") or []:
                    print(f"       suggested    : {t.get('title')!r} in {t.get('timelineLabel')!r} "
                          f"(resolved={t.get('resolvedToTaxonomyLevel')})")
                if rc.get("retargetedToNearerGoal"):
                    print(f"       RE-TARGETED  effective={rc.get('effectiveTarget')!r}")
            else:
                print("    no reality check")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
