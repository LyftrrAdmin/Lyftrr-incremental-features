"""Offline smoke of the stage-detail split (TRAJECTORY_DETAILED_STAGE_COUNT).

Runs the real enrichment pipeline on two catalog trajectories and records, per
stage, what milestones come out, how many LLM steps were invoked, and how long
enrichment took. No network, no Redis, no DB: provider is forced to `mock`, so
the *content* of detailed stages is the deterministic fallback content — but
the code paths, shapes, LLM-step invocation counts, and timings are real.

Run from apps/AI:  python scripts/smoke_detail_split.py [output.json]
"""

import asyncio
import copy
import json
import os
import sys
import time
from pathlib import Path

os.environ["LLM_CHAT_PROVIDER"] = "mock"
os.environ["TRAJECTORY_ACTION_AUTHORING_ENABLED"] = "false"
os.environ["TRAJECTORY_DETAILED_STAGE_COUNT"] = "2"
os.environ["LLM_TRACING_ENABLED"] = "false"

APP_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP_ROOT))

from app.services.skills.loader import load_skills_from_json  # noqa: E402
from app.services.taxonomy.loader import load_taxonomy_from_json  # noqa: E402

load_taxonomy_from_json()
load_skills_from_json()

from app.derivation import pipeline  # noqa: E402
from app.services.bff_trajectory_catalog import (  # noqa: E402
    ProfileFields,
    map_catalog_document_to_milestones_payload,
)
from app.services.trajectory_milestone_fallback import (  # noqa: E402
    _milestone_gen_system,
    normalize_llm_milestones_payload,
)

# --- no Redis: cache becomes a no-op -----------------------------------------


async def _no_cached(*a, **k):
    return None


async def _no_set(*a, **k):
    return None


pipeline.get_cached_derivation = _no_cached
pipeline.set_cached_derivation = _no_set

# --- LLM-step call counters ---------------------------------------------------

CALLS = {
    "derive_milestone_skills": 0,
    "tag_activities_with_skills": 0,
    "author_action_rows": 0,
}

_orig_skills = pipeline.derive_milestone_skills
_orig_tag = pipeline.tag_activities_with_skills
_orig_author = pipeline.author_action_rows


async def _count_skills(*a, **k):
    CALLS["derive_milestone_skills"] += 1
    return await _orig_skills(*a, **k)


async def _count_tag(*a, **k):
    CALLS["tag_activities_with_skills"] += 1
    return await _orig_tag(*a, **k)


async def _count_author(*a, **k):
    CALLS["author_action_rows"] += 1
    return await _orig_author(*a, **k)


pipeline.derive_milestone_skills = _count_skills
pipeline.tag_activities_with_skills = _count_tag
pipeline.author_action_rows = _count_author

# --- load catalog docs --------------------------------------------------------

SAMPLES = json.load(open(APP_ROOT / "sample_trajectories.json", encoding="utf-8"))
BY_ID = {t["trajectory_id"]: t for t in SAMPLES}

doc_a = BY_ID["traj_eng_senior_swe_to_staff_engineer"]  # 3 stages as shipped

# Trajectory B: SWE -> PM extended with 2 synthetic stages (marked) so the
# light behaviour shows on stages 3 AND 4.
doc_b = copy.deepcopy(BY_ID["traj_eng_swe_to_product_manager"])
doc_b["stages"].append(
    {
        "stage_number": 3,
        "title": "Own a Product Area End to End [synthetic test stage]",
        "objective": "Run discovery-to-launch for one product area with measurable business outcomes.",
        "skills_to_acquire": [
            {"skill_name": "Product Strategy", "skill_category": "domain"},
            {"skill_name": "Stakeholder Management", "skill_category": "soft"},
        ],
        "milestones": [
            {
                "milestone": "Ship two roadmap initiatives with adoption and revenue metrics attached",
                "evidence": "Launch reviews with before/after metrics",
            },
            {
                "milestone": "Run quarterly planning for your product area across engineering and design",
                "evidence": "Published quarterly plan and retro",
            },
        ],
        "salary_at_stage_end_inr": {"median": 3_800_000},
    }
)
doc_b["stages"].append(
    {
        "stage_number": 4,
        "title": "Step Up to Senior PM Scope [synthetic test stage]",
        "objective": "Own a multi-team product line and mentor associate PMs.",
        "skills_to_acquire": [
            {"skill_name": "Data Analysis", "skill_category": "technical"},
            {"skill_name": "Leadership", "skill_category": "soft"},
        ],
        "milestones": [
            {
                "milestone": "Define and land the annual strategy for a multi-team product line",
                "evidence": "Approved strategy document and OKRs",
            },
            {
                "milestone": "Mentor two associate PMs through their first independent launches",
                "evidence": "Mentee launches and feedback",
            },
        ],
        "salary_at_stage_end_inr": {"median": 4_600_000},
    }
)

PROFILES = {
    "A": ProfileFields(
        current_role="Senior Software Engineer",
        target_role="Staff Engineer",
        industry="Technology",
    ),
    "B": ProfileFields(
        current_role="Software Engineer",
        target_role="Senior Product Manager",
        industry="Technology",
    ),
}


async def run_trajectory(doc, profile):
    payload = map_catalog_document_to_milestones_payload(doc, profile)
    stage_reports = []
    for stage in payload["stages"]:
        single = {
            "stages": [copy.deepcopy(stage)],
            "detailsCache": payload.get("detailsCache") or {},
        }
        before = dict(CALLS)
        t0 = time.perf_counter()
        enriched = await pipeline.enrich_milestones_payload(
            single,
            catalog_trajectory_id=doc["trajectory_id"],
            catalog_doc=doc,
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        llm_steps = {k: CALLS[k] - before[k] for k in CALLS}
        stage_reports.append(
            {
                "stage": enriched["stages"][0],
                "elapsed_ms": elapsed_ms,
                "llm_step_invocations": llm_steps,
                "llm_step_total": sum(llm_steps.values()),
            }
        )
    return {
        "trajectory_id": doc["trajectory_id"],
        "title": doc.get("title"),
        "stages": stage_reports,
    }


async def main():
    results = {}
    for label, doc in (("A", doc_a), ("B", doc_b)):
        results[label] = await run_trajectory(doc, PROFILES[label])

    # Normalization enforcement demo: the LLM fallback path when the model
    # IGNORES the light instruction and writes a full stage-3 milestone anyway.
    raw_llm = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "milestones": [
                    {
                        "sortOrder": 1,
                        "name": "Lead a cross-team project",
                        "description": "Take ownership of a cross-team initiative and deliver it end to end.",
                        "rationale": "Visibility with senior stakeholders.",
                        "recommendedActions": [
                            "Volunteer for the next cross-team initiative",
                            "Set up a weekly sync",
                        ],
                        "careerValueInr": 400000,
                    }
                ],
            },
            {
                "number": 3,
                "name": "Consolidation",
                "milestones": [
                    {
                        "sortOrder": 1,
                        "name": "Own the product line",
                        "description": "A long description the model was explicitly told not to write for stage 3, with lots of detail that would render as a paragraph in the UI.",
                        "rationale": "Also should not be here.",
                        "recommendedActions": [
                            "Define and land the annual strategy for the product line, working closely with engineering, design and data science leadership to make sure every quarter ladders up",
                            "Mentor two associate PMs",
                            "Run quarterly planning",
                            "Present results to the exec team",
                            "A fifth action that gets dropped",
                        ],
                        "careerValueInr": 4600000,
                    }
                ],
            },
        ]
    }
    normalized = normalize_llm_milestones_payload(
        copy.deepcopy(raw_llm), detailed_stage_count=2
    )

    out = {
        "meta": {
            "provider": (
                "mock (content of detailed stages is deterministic fallback; "
                "code paths, LLM-step counts, shapes and timings are real)"
            ),
            "trajectory_detailed_stage_count": 2,
        },
        "results": results,
        "llm_prompt_rules_now_sent": _milestone_gen_system(2).split("Rules:")[1].strip(),
        "normalization_demo": {"raw": raw_llm, "normalized": normalized},
    }
    dest = sys.argv[1] if len(sys.argv) > 1 else "smoke_detail_split_output.json"
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print("written:", dest)

    for label, res in results.items():
        print(f"\n=== {label}: {res['title']} ===")
        for sr in res["stages"]:
            st = sr["stage"]
            m0 = st["milestones"][0]
            rows = m0.get("taggedActivities") or []
            print(
                f"stage {st['number']}: llm_steps={sr['llm_step_total']} "
                f"elapsed={sr['elapsed_ms']}ms "
                f"desc={'<empty>' if not m0.get('description') else repr(m0['description'][:60])} "
                f"rows={len(rows)} "
                f"details_per_row={[len(r.get('details') or []) for r in rows]} "
                f"gain_per_row={[r.get('gain') for r in rows]}"
            )


asyncio.run(main())
