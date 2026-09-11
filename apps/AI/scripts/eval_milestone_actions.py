"""Measure milestone action-row quality, per arm, on a frozen fixture set.

Deterministic and offline for the ``b0-today`` and ``b1-deterministic`` arms:
both are pure functions over committed catalog documents, so the "experiment
tracking" this warrants is one committed JSON report per arm that the test
thresholds can cite. Same convention as ``eval_role_resolution.py``.

    python scripts/eval_milestone_actions.py --build-fixtures
    python scripts/eval_milestone_actions.py --arm b0-today
    python scripts/eval_milestone_actions.py --arm b1-deterministic

Arms:
  b0-today          the two-row output recorded in the fixture at freeze time.
                    Frozen on purpose: it stays comparable after the generator
                    is changed.
  b1-deterministic  the live generator, re-run now. Equal to b0 before the
                    deterministic split lands, and the honest baseline the LLM
                    arm has to beat afterwards.
  llm / b2-human    added by spec tasks T3.1 and T3.2.

Spec: .claude/specs/milestone_improvements/Phase1 (metrics in 01 section 3).
"""

from __future__ import annotations

import argparse
import json
import re
import statistics
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.derivation.validation import (  # noqa: E402
    CATEGORY_NOUNS,
    GENERIC_MODIFIERS,
    first_token,
    is_imperative,
    looks_imperative,
    severity_of,
    validate_action_rows,
)
from app.services.skills.loader import lookup_skill_key  # noqa: E402
from app.services.bff_trajectory_catalog import (  # noqa: E402
    ProfileFields,
    map_catalog_document_to_milestones_payload,
)

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "sample_trajectories.json"
FIXTURES = ROOT / "tests" / "fixtures"
REPORTS = ROOT / "tests" / "reports"
CASES = FIXTURES / "milestone_action_cases.json"
DEV_CASES = FIXTURES / "milestone_action_dev_cases.json"

#: Trajectories whose milestones form the dev subset used for prompt
#: iteration. See the ``dev_overlap`` note written into the fixture header:
#: the repo holds only 22 real catalog milestones, so dev is a labelled subset
#: of the eval set rather than a disjoint split.
DEV_TRAJECTORIES = (
    "traj_eng_senior_swe_to_staff_engineer",
    "traj_data_analyst_to_data_scientist",
)

ARMS = ("b0-today", "b1-deterministic", "llm", "b2-human")

# ---------------------------------------------------------------------------
# Thresholds for the `llm` arm, from
# .claude/specs/milestone_improvements/Phase2/04.implementation.md section 12.
#
# They live here rather than in the test so the harness and the gate cannot
# drift apart, and so the number a report is judged against is visible next to
# the code that produces it. tests/test_milestone_actions_eval.py imports them.
#
# No test read a milestone_actions_*.json report before this. That is how a 75%
# fallback rate shipped unnoticed, and it is the gap these bars close.
# ---------------------------------------------------------------------------

#: A milestone falling back to the deterministic template is the reported
#: defect. Measured at 0.75 across the four screenshot personas.
MAX_FALLBACK_RATE = 0.10
#: R5 and R11 are the only rules allowed to cost a row. A row lost to either is
#: a hallucination avoided, so this is a budget rather than a target - but a
#: number above zero wants explaining, not accepting.
MAX_BLOCKED_ROWS = 0
#: Cases with no violation of any tier.
MIN_CONTENT_RULE_PASS_RATE = 0.85
#: R1, measured with the same predicate R1 itself uses.
MIN_VERB_FIRST_RATE = 0.95
#: Below four rows the progress badge is back to coarse steps.
MIN_ROWS_PER_MILESTONE_MEDIAN = 4
#: 1.0 means every row in a milestone carries the identical sub-point pair or
#: outcome line - the screenshot defect exactly.
MAX_UNIFORMITY = 0.34


# ---------------------------------------------------------------------------
# Fixture construction
# ---------------------------------------------------------------------------


def _load_catalog() -> List[Dict[str, Any]]:
    with open(CATALOG, encoding="utf-8") as fh:
        docs = json.load(fh)
    if not isinstance(docs, list):
        raise SystemExit(f"{CATALOG} is not a list of trajectory documents")
    return docs


def _profile() -> ProfileFields:
    # The generator's profile argument only affects display titles, never the
    # action rows. Kept constant so the fixture is reproducible, and carries no
    # Riser data.
    return ProfileFields(current_role="", target_role="")


def _source_text(stage: Dict[str, Any], milestone: Dict[str, Any]) -> str:
    """Everything an author is allowed to ground a row in (spec 02 section 5.4)."""
    parts = [
        str(milestone.get("milestone") or ""),
        str(milestone.get("evidence") or ""),
        str(milestone.get("how_to_achieve") or ""),
        str(milestone.get("description") or ""),
        str(stage.get("title") or ""),
        str(stage.get("objective") or ""),
    ]
    for skill in stage.get("skills_to_acquire") or []:
        if isinstance(skill, dict):
            parts.append(str(skill.get("skill_name") or ""))
            parts.append(str(skill.get("how_to_acquire") or ""))
            parts.append(str(skill.get("skill_category") or ""))
    return " ".join(p for p in parts if p)


def build_fixtures() -> Dict[str, Any]:
    """Freeze the fixture set from committed catalog documents.

    Every case is real catalog content. Nothing here is synthesised: a
    fabricated fixture set would invalidate every metric downstream.
    """
    docs = _load_catalog()
    cases: List[Dict[str, Any]] = []
    for doc in docs:
        payload = map_catalog_document_to_milestones_payload(doc, _profile())
        stages_in = [st for st in (doc.get("stages") or [])[:6] if isinstance(st, dict)]
        for si, (stage_in, stage_out) in enumerate(zip(stages_in, payload["stages"])):
            ms_in = [m for m in (stage_in.get("milestones") or [])[:8]]
            for mi, (m_in, m_out) in enumerate(zip(ms_in, stage_out["milestones"])):
                if not isinstance(m_in, dict):
                    continue
                cases.append(
                    {
                        "id": f"{doc['trajectory_id']}:s{si + 1}:m{mi + 1}",
                        "trajectory_id": doc["trajectory_id"],
                        "function": doc.get("function"),
                        "stage_index": si,
                        "milestone_index": mi,
                        "stage_title": stage_in.get("title"),
                        "stage_objective": stage_in.get("objective"),
                        "timeline_label": stage_out.get("timelineLabel"),
                        "milestone": m_in,
                        "stage_skills": [
                            s
                            for s in (stage_in.get("skills_to_acquire") or [])
                            if isinstance(s, dict)
                        ],
                        "source_text": _source_text(stage_in, m_in),
                        # What the generator produces today, frozen at build
                        # time so it stays comparable after the generator
                        # changes.
                        "today": {
                            "description": m_out.get("description"),
                            "rationale": m_out.get("rationale"),
                            "recommended_actions": m_out.get("recommendedActions") or [],
                        },
                    }
                )

    header = {
        "source": "apps/AI/sample_trajectories.json",
        "built_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "case_count": len(cases),
        "trajectory_count": len({c["trajectory_id"] for c in cases}),
        "functions": sorted({str(c["function"]) for c in cases}),
        "note": (
            "Real committed catalog content only. The spec asked for 40 "
            "milestones across 6 trajectories; the repo contains 22 across 5. "
            "See the plan's Revisions section."
        ),
        "dev_overlap": (
            "milestone_action_dev_cases.json is a labelled SUBSET of this "
            "file, not a disjoint split, because a disjoint split of 22 cases "
            "would leave an eval set too small and too narrow to cover the "
            "engineering IC track."
        ),
    }
    FIXTURES.mkdir(parents=True, exist_ok=True)
    with open(CASES, "w", encoding="utf-8") as fh:
        json.dump({**header, "cases": cases}, fh, indent=2, ensure_ascii=False)
    dev = [c for c in cases if c["trajectory_id"] in DEV_TRAJECTORIES]
    with open(DEV_CASES, "w", encoding="utf-8") as fh:
        json.dump(
            {**header, "case_count": len(dev), "subset_of": CASES.name, "cases": dev},
            fh,
            indent=2,
            ensure_ascii=False,
        )
    return {
        "cases": len(cases),
        "dev_cases": len(dev),
        "trajectories": header["trajectory_count"],
        "functions": header["functions"],
    }


def load_cases(path: Path = CASES) -> List[Dict[str, Any]]:
    if not path.exists():
        raise SystemExit(f"{path} missing - run --build-fixtures first")
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)["cases"]


# ---------------------------------------------------------------------------
# Arms
# ---------------------------------------------------------------------------


def _rows_from_strings(actions: List[str]) -> List[Dict[str, Any]]:
    """Wrap flat action strings as rows so one validator handles every arm.

    Before the structure lands, ``details`` and ``gain`` are genuinely absent,
    so R8 and R9 fire on every row. That is the gap being measured, not a bug
    in the harness.
    """
    return [{"action": a, "details": [], "gain": None} for a in actions]


def arm_b0_today(case: Dict[str, Any]) -> Dict[str, Any]:
    today = case["today"]
    return {
        "description": today.get("description") or "",
        "rows": _rows_from_strings(list(today.get("recommended_actions") or [])),
    }


def arm_b1_deterministic(case: Dict[str, Any], docs_by_id: Dict[str, Any]) -> Dict[str, Any]:
    doc = docs_by_id[case["trajectory_id"]]
    payload = map_catalog_document_to_milestones_payload(doc, _profile())
    milestone = payload["stages"][case["stage_index"]]["milestones"][
        case["milestone_index"]
    ]
    return {
        "description": milestone.get("description") or "",
        "rows": _rows_from_strings(list(milestone.get("recommendedActions") or [])),
    }


def _stage_from_case(case: Dict[str, Any]) -> Dict[str, Any]:
    """Rebuild the stage dict the authoring path expects from a fixture case."""
    return {
        "title": case.get("stage_title") or "",
        "objective": case.get("stage_objective") or "",
        "skills_to_acquire": list(case.get("stage_skills") or []),
    }


def _derived_skills(stage: Dict[str, Any]) -> List[Any]:
    """The milestone skills the authoring call needs, from a fixture stage.

    Deliberately not ``fallback_milestone_skills()``. That helper resolves each
    stage skill through the canonical skills registry, and the catalog names in
    these fixtures ("Distributed Systems Design") are not registry entries, so
    it returns an empty list - and ``author_action_rows`` then returns *zero*
    rows, which would make every case in this report look like an empty
    milestone. The authoring call only needs the keys to be self-consistent
    with the rows it authors, so they are slugged from the skill names here.

    Worth knowing beyond this script: an empty derived-skill list is a real
    production path to a milestone with no checklist at all.
    """
    from app.derivation.schemas import MilestoneSkillOutcome
    from app.derivation.validation import normalize_proficiency_target

    out: List[Any] = []
    seen: set = set()
    for item in stage.get("skills_to_acquire") or []:
        if not isinstance(item, dict):
            continue
        name = str(item.get("skill_name") or item.get("skill") or "").strip()
        if not name:
            continue
        key = lookup_skill_key(name) or "_".join(
            w for w in re.findall(r"[a-z0-9]+", name.lower())
        )
        if not key or key in seen:
            continue
        seen.add(key)
        out.append(
            MilestoneSkillOutcome(
                skill_key=key,
                proficiency_target=normalize_proficiency_target(
                    str(item.get("proficiency_target") or "")
                ),
            )
        )
        if len(out) >= 3:
            break
    return out


def arm_llm(
    cases: List[Dict[str, Any]], *, concurrency: int = 4
) -> Dict[str, Dict[str, Any]]:
    """Author every case for real, and return the results keyed by case id.

    Runs the production ladder - ``author_action_rows`` - not a copy of it, so
    a number in this report is a number about the code that ships. Bounded
    concurrency because 22 cases fired at once is a stampede, and the Redis
    cache is bypassed on purpose: a cached row from before the fix would score
    as if the fix worked.

    The rows come back as models, so they are flattened to the dict shape the
    validator and the other arms use.
    """
    import asyncio

    from app.derivation.action_authoring import author_action_rows

    async def one(case: Dict[str, Any], gate: "asyncio.Semaphore") -> Dict[str, Any]:
        stage = _stage_from_case(case)
        skills = _derived_skills(stage)
        async with gate:
            authored = await author_action_rows(
                case["milestone"], stage, skills, index=case.get("milestone_index") or 0
            )
        return {
            "description": authored.description or "",
            "provenance": authored.provenance,
            "rows": [
                {
                    "action": r.action,
                    "skillKey": r.skill_key,
                    "needsReview": bool(r.needs_review),
                    "details": [{"text": d.text} for d in r.details],
                    "gain": r.gain,
                }
                for r in authored.rows
            ],
        }

    async def run_all() -> List[Dict[str, Any]]:
        gate = asyncio.Semaphore(concurrency)
        return await asyncio.gather(*(one(c, gate) for c in cases))

    results = asyncio.run(run_all())
    return {case["id"]: result for case, result in zip(cases, results)}


# ---------------------------------------------------------------------------
# Metrics
# ---------------------------------------------------------------------------


def _grounded_in_skill(text: str, case: Dict[str, Any]) -> bool:
    """Does a detail line name something from the stage skills or milestone?"""
    low = text.lower()
    terms = [
        str(s.get("skill_name") or "").lower()
        for s in case.get("stage_skills") or []
        if isinstance(s, dict)
    ]
    terms += [w for w in str(case["milestone"].get("milestone") or "").lower().split()]
    return any(t and len(t) > 3 and t in low for t in terms)


def _uniformity(values: List[Any]) -> float | None:
    """How close a milestone comes to printing one value under every row.

    1.0 means every row carries the identical value - the reported defect, one
    pair of sub-points and one outcome sentence repeated down the column. 0.0
    means every row differs. ``None`` when there is nothing to measure (fewer
    than two rows carry a value), so an absent value is never scored as a
    repeated one.
    """
    present = [v for v in values if v]
    if len(present) < 2:
        return None
    distinct = len(set(present))
    return round(1.0 - (distinct - 1) / (len(present) - 1), 4)


def score(cases: List[Dict[str, Any]], produce) -> Dict[str, Any]:
    per_case: List[Dict[str, Any]] = []
    rule_counts: Counter[str] = Counter()
    r1_tokens: Counter[str] = Counter()
    row_counts: List[int] = []
    detail_counts: List[int] = []
    total_rows = 0
    verb_first = 0
    with_gain = 0
    dup_description = 0
    grounded_details = 0
    total_details = 0
    banned = 0
    provenance_counts: Counter[str] = Counter()
    pair_uniformity: List[float] = []
    gain_uniformity: List[float] = []

    for case in cases:
        out = produce(case)
        rows = out["rows"]
        description = out["description"]
        # Arms that predate the authoring ladder have no provenance. Calling
        # that "authored" would make a deterministic arm look like a model
        # arm, so it is recorded as its own value.
        provenance = str(out.get("provenance") or "n/a")
        provenance_counts[provenance] += 1
        milestone = case["milestone"]
        allowed = {
            str(s.get("skill_name") or "")
            for s in case.get("stage_skills") or []
            if isinstance(s, dict)
        }
        violations = validate_action_rows(
            rows,
            milestone_name=str(milestone.get("milestone") or ""),
            milestone_description=description,
            source_text=case.get("source_text") or "",
            evidence=str(milestone.get("evidence") or ""),
            allowed_skill_keys=None,
            report=True,
        )
        for v in violations:
            rule_counts[v.rule_id] += 1
            if v.rule_id == "R1":
                r1_tokens[v.offending] += 1
            if v.rule_id == "R5":
                banned += 1

        # The two uniformity numbers: identical sub-points and identical
        # outcome lines down one milestone's column. Computed for any arm, so
        # a fallback-heavy run shows up here rather than only in the rate.
        pair_score = _uniformity(
            [
                frozenset(
                    str(d.get("text") if isinstance(d, dict) else d)
                    for d in (r.get("details") or [])
                )
                for r in rows
            ]
        )
        if pair_score is not None:
            pair_uniformity.append(pair_score)
        gain_score = _uniformity([str(r.get("gain") or "") for r in rows])
        if gain_score is not None:
            gain_uniformity.append(gain_score)

        row_counts.append(len(rows))
        total_rows += len(rows)
        for r in rows:
            action = str(r.get("action") or "")
            # looks_imperative(), not is_imperative(): this metric reports on
            # R1, and R1 changed to the open predicate. Reporting the closed
            # one here would put the harness and the gate into disagreement,
            # which is exactly what one shared validator exists to prevent.
            if looks_imperative(action):
                verb_first += 1
            if str(r.get("gain") or "").strip():
                with_gain += 1
            details = [str(d) for d in (r.get("details") or [])]
            detail_counts.append(len(details))
            for d in details:
                total_details += 1
                if _grounded_in_skill(d, case):
                    grounded_details += 1

        first_row = str(rows[0].get("action") or "") if rows else ""
        norm = lambda s: " ".join(s.split()).strip().lower().rstrip(".")  # noqa: E731
        if first_row and norm(description) == norm(first_row):
            dup_description += 1

        per_case.append(
            {
                "id": case["id"],
                "provenance": provenance,
                "rows": len(rows),
                "rows_flagged": sum(
                    1 for r in rows if r.get("needsReview") or r.get("needs_review")
                ),
                "detail_pair_uniformity": pair_score,
                "gain_uniformity": gain_score,
                "actions": [str(r.get("action") or "") for r in rows],
                "description": description,
                "description_equals_row_1": bool(
                    first_row and norm(description) == norm(first_row)
                ),
                "violations": [
                    {
                        "row": v.row_index,
                        "rule": v.rule_id,
                        # The tier is what decides whether this cost the row.
                        # Without it a report cannot tell a dropped row from a
                        # flagged one, which is the whole point of F2.
                        "severity": severity_of(v.rule_id),
                        "offending": v.offending,
                    }
                    for v in violations
                ],
            }
        )

    n = len(cases) or 1
    rows_denominator = total_rows or 1
    metrics = {
        "cases": len(cases),
        "rows_total": total_rows,
        "rows_per_milestone_median": statistics.median(row_counts) if row_counts else 0,
        "rows_per_milestone_min": min(row_counts) if row_counts else 0,
        "rows_per_milestone_max": max(row_counts) if row_counts else 0,
        "description_equals_row_1_rate": round(dup_description / n, 4),
        "verb_first_rate": round(verb_first / rows_denominator, 4),
        "conjunction_rate": round(rule_counts["R2"] / rows_denominator, 4),
        "gain_presence_rate": round(with_gain / rows_denominator, 4),
        "details_per_row_median": (
            statistics.median(detail_counts) if detail_counts else 0
        ),
        "banned_token_count": banned,
        "grounded_detail_rate": (
            round(grounded_details / total_details, 4) if total_details else 0.0
        ),
        "content_rule_pass_rate": round(
            sum(1 for c in per_case if not c["violations"]) / n, 4
        ),
        # F6. The number whose absence let a 75% fallback rate ship unnoticed.
        "fallback_rate": round(provenance_counts["fallback"] / n, 4),
        "partial_rate": round(provenance_counts["partial"] / n, 4),
        "blocked_row_count": sum(
            1
            for c in per_case
            for v in c["violations"]
            if v["severity"] == "block" and v["row"] >= 0
        ),
        "detail_pair_uniformity": (
            round(statistics.mean(pair_uniformity), 4) if pair_uniformity else None
        ),
        "gain_uniformity": (
            round(statistics.mean(gain_uniformity), 4) if gain_uniformity else None
        ),
    }
    return {
        "metrics": metrics,
        "per_rule": dict(sorted(rule_counts.items())),
        "per_rule_severity": {
            rule: severity_of(rule) for rule in sorted(rule_counts)
        },
        "provenance": dict(sorted(provenance_counts.items())),
        "r1_first_token_histogram": dict(r1_tokens.most_common()),
        "cases": per_case,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--build-fixtures",
        action="store_true",
        help="freeze the fixture set from apps/AI/sample_trajectories.json",
    )
    parser.add_argument("--arm", choices=ARMS)
    parser.add_argument("--dev", action="store_true", help="score the dev subset")
    parser.add_argument("--out", default=None)
    parser.add_argument(
        "--concurrency",
        type=int,
        default=4,
        help="in-flight authoring calls for --arm llm",
    )
    args = parser.parse_args()

    if args.build_fixtures:
        print(json.dumps(build_fixtures(), indent=2))
        return 0
    if not args.arm:
        parser.error("pass --arm or --build-fixtures")

    cases = load_cases(DEV_CASES if args.dev else CASES)
    if args.arm == "b0-today":
        produce = arm_b0_today
    elif args.arm == "b1-deterministic":
        docs_by_id = {d["trajectory_id"]: d for d in _load_catalog()}
        produce = lambda case: arm_b1_deterministic(case, docs_by_id)  # noqa: E731
    elif args.arm == "llm":
        from app.config import get_settings

        provider = (get_settings().llm_chat_provider or "mock").lower()
        if provider == "mock":
            raise SystemExit(
                "arm 'llm' needs a real chat provider. Under 'mock' the "
                "authoring path returns the deterministic fallback by design, "
                "so the run would record a 100% fallback rate as truth. Set "
                "LLM_CHAT_PROVIDER and try again."
            )
        authored = arm_llm(cases, concurrency=args.concurrency)
        produce = lambda case: authored[case["id"]]  # noqa: E731
    else:
        raise SystemExit(
            f"arm '{args.arm}' is not implemented yet - do not report a "
            "number for it"
        )

    report = {
        "arm": args.arm,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "fixture": (DEV_CASES if args.dev else CASES).name,
        "notes": [
            "R8 and R9 fire on every row for the b0/b1 arms because details "
            "and gain do not exist yet. That is the measured gap.",
            "r1_first_token_histogram distinguishes a forgotten verb (many "
            "rows failing on one real verb) from a bare noun phrase.",
        ],
        **score(cases, produce),
    }
    REPORTS.mkdir(parents=True, exist_ok=True)
    out = Path(args.out) if args.out else REPORTS / f"milestone_actions_{args.arm}.json"
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2, ensure_ascii=False)
    print(f"wrote {out}")
    print(json.dumps(report["metrics"], indent=2))
    print("per_rule:", json.dumps(report["per_rule"]))
    print("R1 first tokens:", json.dumps(report["r1_first_token_histogram"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
