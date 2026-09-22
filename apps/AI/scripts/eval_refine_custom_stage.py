"""Measure action-row quality for stages a Riser adds through Edit Roadmap.

    python scripts/eval_refine_custom_stage.py --arm llm
    python scripts/eval_refine_custom_stage.py --arm today

Arms:
  today  the payload as it shipped: no authoring pass. Every milestone carries
         the two placeholder strings, no details, no gain. The floor this work
         has to beat, kept runnable so the comparison stays honest.
  llm    the authoring pass against a real chat provider. Needs
         LLM_CHAT_PROVIDER=vertex and working Vertex credentials.

The eight fixtures are `tests/fixtures/refine_custom_stage/cases.py`; the first
two are the reported runs verbatim. Only the *authoring* call is live -- the
refine-enrichment response is replayed from the fixture, so a run measures row
quality rather than the enrichment model's mood.

Writes one committed report per arm to `tests/reports/`, which
`tests/test_refine_custom_stage_eval.py` asserts against. The report is the
point: a metric nobody asserts is a metric nobody notices breaking, which is how
a 75% fallback rate shipped unnoticed on the catalog path.

Spec: .claude/specs/edit-roadmap/01.custom-stage-action-authoring.md section 3.
"""

from __future__ import annotations

import argparse
import asyncio
import copy
import json
import statistics
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.derivation.validation import severity_of, validate_action_rows  # noqa: E402
from app.services.bff_trajectory_catalog import ProfileFields  # noqa: E402
from app.services.skills.loader import (  # noqa: E402
    load_skills_from_json,
    lookup_skill_key,
)
from app.services.taxonomy.loader import load_taxonomy_from_json  # noqa: E402

REPORT_DIR = Path(__file__).resolve().parents[1] / "tests" / "reports"

# --------------------------------------------------------------------------
# Thresholds. Imported by the test rather than retyped there, so the gate and
# the measurement can never disagree.
#
# The rule IDs are the ones that actually describe this defect. The spec named
# R4, which is "echoes the milestone title" -- unrelated. R6/R7/R8 are the
# detail rules, R9 is the gain rule, and R5/R11 are the only two BLOCK-tier
# rules, so those are what a ship gate has to read.
# --------------------------------------------------------------------------

MIN_RICH_MILESTONE_RATE = 0.95      # milestones with >=1 row carrying details AND gain
MIN_ROWS_PER_MILESTONE_MEDIAN = 3
# R6/R7/R8 are FLAG tier in RULE_SEVERITY: the row still ships, carrying
# needsReview. Against a non-deterministic model an absolute zero would make
# this gate flaky rather than informative, so the flag-tier detail rules get a
# rate. R9 (empty or over-length gain) and the two BLOCK-tier rules do not:
# those are structural, and a single occurrence is a real regression.
MAX_DETAIL_RULE_VIOLATION_RATE = 0.05   # R6, R7, R8, per emitted row
MAX_GAIN_RULE_VIOLATIONS = 0            # R9
MAX_BLOCKED_ROWS = 0                    # R5, R11
MIN_NON_FALLBACK_RATE = 0.80
MIN_SKILL_KEY_RESOLUTION = 1.0
MIN_CROSS_PROFILE_DISTINCTNESS = 1.0

DETAIL_RULES = ("R6", "R7", "R8")
GAIN_RULES = ("R9",)

PLACEHOLDERS = ("Discuss progress with your manager", "Block focus time weekly")


# --------------------------------------------------------------------------


def _profile(case: Dict[str, Any]) -> ProfileFields:
    fields = dict(case["profile"])
    fields["skills"] = tuple(fields.get("skills") or ())
    return ProfileFields(**fields)


class _ReplayEnrichment:
    """Answers the enrichment call from the fixture, defers everything else."""

    def __init__(self, response: Dict[str, Any], live: Any) -> None:
        self._response = response
        self._live = live

    async def complete(self, messages: List[Dict[str, str]], **kwargs: Any) -> str:
        from app.derivation.prompts import (
            ACTION_AUTHORING_SYSTEM,
            MILESTONE_SKILLS_SYSTEM,
        )

        system = messages[0]["content"]
        if system in (ACTION_AUTHORING_SYSTEM, MILESTONE_SKILLS_SYSTEM):
            return await self._live.complete(messages, **kwargs)
        return json.dumps(self._response)


async def run_case(
    case: Dict[str, Any], *, arm: str, sources: Dict[str, str]
) -> Dict[str, Any]:
    import app.derivation.action_authoring as authoring
    import app.services.trajectory_refinement as refinement
    from app.llm.factory import get_chat_provider

    # Record the exact source text the content rules were checked against.
    # Recomputing it afterwards would be circular: authoring rewrites the
    # milestone description and actions, so a post-hoc source would contain the
    # very strings R11 is meant to catch as ungrounded.
    original_source = authoring.action_source_text

    def _recording(stage: Dict[str, Any], milestone: Dict[str, Any]) -> str:
        text = original_source(stage, milestone)
        name = str(milestone.get("milestone") or milestone.get("name") or "")
        sources[name] = text
        return text

    authoring.action_source_text = _recording

    provider = _ReplayEnrichment(case["enrich_response"], get_chat_provider())

    original_provider = refinement.get_chat_provider
    original_focus = refinement.apply_focus_to_details_cache_async
    original_settings = refinement.get_settings

    class _S:
        def __getattr__(self, name: str) -> Any:
            return getattr(original_settings(), name)

        trajectory_refine_action_authoring_enabled = arm == "llm"

    async def _no_focus(stages: Any, details: Any, **_: Any) -> Any:
        return details

    refinement.get_chat_provider = lambda: provider
    refinement.apply_focus_to_details_cache_async = _no_focus
    refinement.get_settings = lambda: _S()
    try:
        return await refinement.enrich_refinement_payload(
            _profile(case),
            copy.deepcopy(case["refinement"]),
            copy.deepcopy(case["current"]),
        )
    finally:
        refinement.get_chat_provider = original_provider
        refinement.apply_focus_to_details_cache_async = original_focus
        refinement.get_settings = original_settings
        authoring.action_source_text = original_source


def score_case(
    case: Dict[str, Any], payload: Dict[str, Any], sources: Dict[str, str]
) -> Dict[str, Any]:
    from app.derivation.schemas import ActionDetail, TaggedActivity

    stages = {s["name"]: s for s in payload["stages"]}
    before = {
        s["name"]: {m["name"] for m in s["milestones"]}
        for s in case["current"]["stages"]
    }

    milestones: List[Dict[str, Any]] = []
    expected = 0
    for name in case["expect"]["authored_stages"]:
        for m in stages[name]["milestones"]:
            if m["name"] in before.get(name, set()):
                continue  # already on the roadmap; not this pass to author
            expected += 1
            if m.get("taggedActivities"):
                milestones.append(m)

    rule_counts: Counter[str] = Counter()
    rows_per_milestone: List[int] = []
    rich = 0
    blocked = 0
    unresolved_keys = 0
    actions: List[str] = []

    for milestone in milestones:
        raw_rows = milestone["taggedActivities"]
        rows_per_milestone.append(len(raw_rows))
        if any(r.get("details") and r.get("gain") for r in raw_rows):
            rich += 1
        actions.extend(r["action"] for r in raw_rows)
        for r in raw_rows:
            if lookup_skill_key(r["skillKey"]) != r["skillKey"]:
                unresolved_keys += 1

        rows = [
            TaggedActivity(
                action=r["action"],
                skillKey=r["skillKey"],
                needsReview=r.get("needsReview", False),
                details=[ActionDetail(text=d["text"]) for d in r.get("details") or []],
                gain=r.get("gain"),
            )
            for r in raw_rows
        ]
        source = sources.get(milestone.get("name") or "", "")
        violations = validate_action_rows(
            rows,
            milestone_name=milestone.get("name") or "",
            milestone_description=milestone.get("description") or "",
            source_text=source,
            allowed_skill_keys={r["skillKey"] for r in raw_rows},
            evidence=milestone.get("rationale") or "",
            report=True,
        )
        for v in violations:
            rule_counts[v.rule_id] += 1
            if severity_of(v.rule_id) == "block":
                blocked += 1

    return {
        "id": case["id"],
        "skipped_expected": case["expect"]["skip"],
        "milestones_with_rows": len(milestones),
        "milestones_expected": expected,
        "rows_total": sum(rows_per_milestone),
        "rows_per_milestone": rows_per_milestone,
        "rich_milestones": rich,
        "blocked_rows": blocked,
        "unresolved_skill_keys": unresolved_keys,
        "rule_counts": dict(rule_counts),
        "placeholder_rows": sum(1 for a in actions if a in PLACEHOLDERS),
        "actions": actions,
    }


def summarise(per_case: List[Dict[str, Any]]) -> Dict[str, Any]:
    scored = [c for c in per_case if not c["skipped_expected"]]
    all_rows = [n for c in scored for n in c["rows_per_milestone"]]
    total_milestones = sum(c["milestones_with_rows"] for c in scored)
    rich = sum(c["rich_milestones"] for c in scored)

    rules: Counter[str] = Counter()
    for c in scored:
        rules.update(c["rule_counts"])

    t1 = next((c for c in per_case if c["id"] == "01-t1-verbatim"), None)
    t9 = next((c for c in per_case if c["id"] == "02-t9-verbatim"), None)
    distinct = 1.0
    if t1 and t9 and t1["actions"] and t9["actions"]:
        overlap = set(t1["actions"]) & set(t9["actions"])
        distinct = 0.0 if overlap else 1.0

    skip_cases = [c for c in per_case if c["skipped_expected"]]

    expected_total = sum(c["milestones_expected"] for c in scored)
    rows_total = sum(c["rows_total"] for c in scored)

    return {
        "milestones_scored": total_milestones,
        "milestones_expected": expected_total,
        "non_fallback_rate": (
            total_milestones / expected_total if expected_total else 0.0
        ),
        "rich_milestone_rate": (rich / total_milestones) if total_milestones else 0.0,
        "rows_per_milestone_median": (
            statistics.median(all_rows) if all_rows else 0
        ),
        "rows_total": rows_total,
        "detail_rule_violations": sum(rules.get(r, 0) for r in DETAIL_RULES),
        "detail_rule_violation_rate": (
            sum(rules.get(r, 0) for r in DETAIL_RULES) / rows_total
            if rows_total
            else 0.0
        ),
        "gain_rule_violations": sum(rules.get(r, 0) for r in GAIN_RULES),
        "blocked_rows": sum(c["blocked_rows"] for c in scored),
        "unresolved_skill_keys": sum(c["unresolved_skill_keys"] for c in scored),
        "skill_key_resolution_rate": (
            1.0
            if sum(c["rows_total"] for c in scored) == 0
            else 1.0
            - sum(c["unresolved_skill_keys"] for c in scored)
            / sum(c["rows_total"] for c in scored)
        ),
        "placeholder_rows": sum(c["placeholder_rows"] for c in per_case),
        "cross_profile_distinctness": distinct,
        "skip_cases_authored_nothing": all(
            c["milestones_with_rows"] == 0 for c in skip_cases
        ),
        "rule_counts": dict(rules),
    }


async def main_async(arm: str) -> int:
    load_taxonomy_from_json()
    load_skills_from_json()
    from tests.fixtures.refine_custom_stage.cases import CASES

    per_case: List[Dict[str, Any]] = []
    for case in CASES:
        sources: Dict[str, str] = {}
        payload = await run_case(case, arm=arm, sources=sources)
        per_case.append(score_case(case, payload, sources))
        last = per_case[-1]
        print(
            f"  {last['id']:<30} milestones={last['milestones_with_rows']} "
            f"rows={last['rows_total']} blocked={last['blocked_rows']}"
        )

    report = {
        "arm": arm,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "fixture_count": len(per_case),
        "summary": summarise(per_case),
        "cases": per_case,
    }
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    out = REPORT_DIR / f"refine_custom_stage_{arm}.json"
    out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\nwrote {out}")
    print(json.dumps(report["summary"], indent=2))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--arm", choices=("today", "llm"), required=True)
    args = parser.parse_args()
    return asyncio.run(main_async(args.arm))


if __name__ == "__main__":
    raise SystemExit(main())
