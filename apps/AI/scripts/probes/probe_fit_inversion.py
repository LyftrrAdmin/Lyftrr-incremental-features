"""Inversion test: does the fit leg read PREFERENCE, or just seniority proximity?

Holds everything constant except career_ambition, and flips it from an
analytics/first-management-step orientation to a brand/agency/exec one.

If fit reads preference, the brand-leaning route (head_of_marketing, whose
embedding_text is about brand, positioning and agency management) should RISE
relative to the analytics route (manager) when the ambition flips.

If the ordering barely moves, fit is reading seniority proximity or text length
out of the document side, not preference out of the query -- and the leg does not
earn its weight.

The measurement that matters is the RELATIVE gap, not absolute cosines: absolute
similarity shifts whenever the query text changes length or vocabulary.
"""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

AMBITION_ANALYTICS = (
    "I want to own the numbers and prove ROI on spend, not manage creative or run an "
    "agency roster. Looking for a first step into managing a small team while staying "
    "close to analytics."
)
AMBITION_BRAND = (
    "I want to own brand and positioning, work with agencies and creative teams, and "
    "eventually represent marketing to the board. Less interested in day-to-day "
    "analytics and channel metrics."
)

ROWS = [
    ("traj_mk_analyst_to_manager", "manager  (analytics/first-mgmt text)"),
    ("traj_mk_analyst_to_head", "head     (brand/agency/board text)"),
    ("traj_mk_analyst_to_cmo_a", "cmo_a    (exec P&L/org scope text)"),
    ("traj_mk_analyst_to_cmo_b", "cmo_b    (long-horizon exec text)"),
]


async def main() -> int:
    from app.db import get_pool
    from app.llm.factory import get_embedding_provider
    from app.services.bff_trajectory_catalog import ProfileFields, build_profile_fit_query
    from app.services.embedding_retrieval import fetch_trajectory_similarity_by_ids
    from app.services.taxonomy.loader import load_taxonomy
    from app.services.taxonomy.role_level_skills_loader import load_role_level_skills

    pool = await get_pool()
    async with pool.acquire() as conn:
        await load_taxonomy(conn)
        await load_role_level_skills(conn)

    def profile(ambition: str) -> ProfileFields:
        return ProfileFields(
            current_role="Marketing Analyst",
            target_role="Marketing Manager",
            years_experience=3,
            skills=("data_analysis", "excel", "communication"),
            industry="Marketing",
            target_timeline="2 years",
            career_ambition=ambition,
        )

    queries = {
        "ANALYTICS": build_profile_fit_query(profile(AMBITION_ANALYTICS)),
        "BRAND": build_profile_fit_query(profile(AMBITION_BRAND)),
    }
    prov = get_embedding_provider()
    vecs = await prov.embed([queries["ANALYTICS"], queries["BRAND"]])

    ids = [r[0] for r in ROWS]
    results = {}
    async with pool.acquire() as conn:
        for label, vec in zip(("ANALYTICS", "BRAND"), vecs):
            results[label] = await fetch_trajectory_similarity_by_ids(conn, vec, ids)

    print("fit leg, same profile, ONLY career_ambition changed\n")
    print(f"{'row':38s} {'ANALYTICS':>10s} {'BRAND':>8s} {'delta':>8s}")
    print("-" * 68)
    for tid, label in ROWS:
        a = results["ANALYTICS"].get(tid)
        b = results["BRAND"].get(tid)
        if a is None or b is None:
            print(f"{label:38s} {'n/a':>10s} {'n/a':>8s}")
            continue
        print(f"{label:38s} {a:10.2f} {b:8.2f} {b - a:+8.2f}")

    a_m = results["ANALYTICS"]["traj_mk_analyst_to_manager"]
    a_h = results["ANALYTICS"]["traj_mk_analyst_to_head"]
    b_m = results["BRAND"]["traj_mk_analyst_to_manager"]
    b_h = results["BRAND"]["traj_mk_analyst_to_head"]
    print()
    print(f"head MINUS manager, analytics ambition : {a_h - a_m:+.2f}")
    print(f"head MINUS manager, brand ambition     : {b_h - b_m:+.2f}")
    print(f"SWING (positive = fit tracks preference): {(b_h - b_m) - (a_h - a_m):+.2f}")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
