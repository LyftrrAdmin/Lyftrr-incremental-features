"""Threshold sweep and pair-ratio report for role resolution.

Deterministic, offline, no DB and no network: the resolver is a scoring function
over a hand-curated taxonomy, so the "experiment tracking" this warrants is one
committed JSON report that the constants can cite.

    python scripts/eval_role_resolution.py --sweep
    python scripts/eval_role_resolution.py --pairs

Thresholds are chosen on the **dev** set only. The held-out set
(role_resolution_eval_cases.json) is never read here — reading it would leak the
acceptance data into the tuning and make the metrics meaningless.
"""

from __future__ import annotations

import argparse
import contextlib
import itertools
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from rapidfuzz import fuzz  # noqa: E402

from app.services.skills.loader import load_skills_from_json  # noqa: E402
from app.services.taxonomy.loader import load_taxonomy_from_json  # noqa: E402
from app.services.taxonomy.role_level_skills_loader import (  # noqa: E402
    load_role_level_skills_from_json,
)
from app.services.taxonomy import role_resolution  # noqa: E402
from app.services.taxonomy.role_resolution import (  # noqa: E402
    resolve_profile_roles,
    resolve_role_with_skills,
)

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "tests" / "fixtures"
DEFAULT_OUT = ROOT / "tests" / "reports" / "role_resolution_sweep.json"

# Pairs that decide the fuzzy thresholds. Each is a claim the numbers have to
# support, not an illustration.
PAIRS = [
    ("software development engineer", "software development manager", "must NOT match"),
    ("software development engineer", "software engineer", "superset; margin decides"),
    ("sde", "software engineer", "acronym: no string metric bridges this"),
    ("swe", "software engineer", "acronym: no string metric bridges this"),
    ("staff engineerr", "staff engineer", "typo: must match"),
    ("data scientists", "data scientist", "plural: must match"),
    ("engineering manger", "engineering manager", "typo: must match"),
    ("site reliability engineer", "engineer", "degenerate subset: must NOT match"),
    ("software development engineer in test", "software engineer", "degenerate subset: must NOT match"),
    ("technical program manager", "program manager", "subset: exact alias handles it"),
    ("software engineer", "systems engineer", "different track: must NOT match"),
    ("software engineer", "product engineer", "different level: must NOT match"),
]


def _load(name: str) -> List[Dict[str, Any]]:
    with (FIXTURES / name).open(encoding="utf-8") as f:
        return json.load(f)


def _catalogs() -> None:
    load_taxonomy_from_json()
    load_skills_from_json()
    load_role_level_skills_from_json()


def pair_table() -> List[Dict[str, Any]]:
    rows = []
    for a, b, note in PAIRS:
        set_ratio = float(fuzz.token_set_ratio(a, b))
        sort_ratio = float(fuzz.token_sort_ratio(a, b))
        rows.append(
            {
                "a": a,
                "b": b,
                "token_set_ratio": round(set_ratio, 1),
                "token_sort_ratio": round(sort_ratio, 1),
                "composite_min": round(min(set_ratio, sort_ratio), 1),
                "expectation": note,
            }
        )
    return rows


def _grade(cases: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Grade a set and report the method mix.

    The mix matters as much as the accuracy here: on a fixture set dominated by
    exact alias hits the headline metrics barely move, and the method counts are
    what actually show a threshold doing something.
    """
    graded = [c for c in cases if not c.get("known_limitation")]
    resolved = track_hits = ordinal_hits = 0
    methods: Dict[str, int] = {}
    for case in graded:
        result = resolve_role_with_skills(
            case["title"],
            case.get("skills") or [],
            years_experience=case.get("years_experience"),
            industry=case.get("industry"),
            professional_function=case.get("professional_function"),
            is_current_leg=bool(case.get("is_current_leg", True)),
        )
        if result is None:
            methods["unresolved"] = methods.get("unresolved", 0) + 1
            continue
        methods[result.method] = methods.get(result.method, 0) + 1
        resolved += 1
        if result.level.track_id == case["expected_track_id"]:
            track_hits += 1
        if result.level.level_id in case["expected_level_ids_allowed"]:
            ordinal_hits += 1
    total = len(graded)
    return {
        "resolution_rate": round(resolved / total, 4) if total else 0.0,
        "track_precision": round(track_hits / resolved, 4) if resolved else 0.0,
        "ordinal_accuracy": round(ordinal_hits / resolved, 4) if resolved else 0.0,
        "method_mix": dict(sorted(methods.items())),
        "sde_vs_manager_rejected": _sde_manager_guard(),
    }


def _sde_manager_guard() -> bool:
    """The pair the fuzzy margin exists for: it must never resolve to the EM track."""
    result = resolve_role_with_skills(
        "Software Development Enginer",
        [],
        years_experience=5,
        is_current_leg=True,
    )
    return result is None or result.level.track_id != "engineering_management"


def _invariant_violations(cases: List[Dict[str, Any]]) -> int:
    violations = 0
    for case in cases:
        roles = resolve_profile_roles(
            "SDE",
            case["title"],
            skill_keys=case.get("skills") or [],
            years_experience=case.get("years_experience"),
            industry=case.get("industry"),
            professional_function=case.get("professional_function"),
        )
        if roles.target is not None:
            violations += 1
    return violations


@contextlib.contextmanager
def _override(**fields: Any):
    """Temporarily change resolver settings.

    Deliberately *not* done through os.environ: app.config.get_settings is
    lru_cached, so mutating the environment mid-process changes nothing unless
    the cache is cleared, and every sweep row would come back identical.
    Patching this module's get_settings is local and needs no global cache
    surgery. Setting the same variables before the process starts works
    normally, which is what makes them usable as kill switches in deployment.
    """
    original = role_resolution.get_settings
    patched = original().model_copy(update=fields)
    role_resolution.get_settings = lambda: patched  # type: ignore[assignment]
    try:
        yield
    finally:
        role_resolution.get_settings = original  # type: ignore[assignment]


def sweep() -> Dict[str, Any]:
    dev = _load("role_resolution_dev_cases.json")
    invariants = _load("role_resolution_invariants.json")

    experiments: Dict[str, Any] = {}

    # E1 - fuzzy acceptance threshold.
    e1 = []
    for value in (85, 88, 90, 92, 95):
        with _override(role_resolution_fuzzy_min_ratio=float(value)):
            e1.append({"fuzzy_min_ratio": value, **_grade(dev)})
    experiments["E1_fuzzy_min_ratio"] = e1

    # E2 - margin that must reject the SDE-vs-manager pair.
    e2 = []
    for value in (0, 3, 5, 10):
        with _override(role_resolution_fuzzy_track_margin=float(value)):
            e2.append({"fuzzy_track_margin": value, **_grade(dev)})
    experiments["E2_fuzzy_track_margin"] = e2

    # E3 - function prior and the cost of disagreeing with it.
    e3 = []
    for bonus, margin in itertools.product((0, 5, 10, 15), (5, 10, 15)):
        with _override(
            role_resolution_function_prior_bonus=float(bonus),
            role_resolution_cross_track_margin=float(margin),
        ):
            e3.append({"function_prior_bonus": bonus, "cross_track_margin": margin, **_grade(dev)})
    experiments["E3_function_prior"] = e3

    # E4 - floor for titles that hint no track at all. Graded on the invariant
    # set too: relaxing this must never let a target-leg title resolve.
    e4 = []
    for value in (45, 55, 65):
        with _override(role_resolution_unhinted_min_score=float(value)):
            row = {"unhinted_min_score": value, **_grade(dev)}
            row["target_leg_invariant_violations"] = _invariant_violations(invariants)
            e4.append(row)
    experiments["E4_unhinted_min_score"] = e4

    return {
        "chosen": {
            "fuzzy_min_ratio": 90.0,
            "fuzzy_track_margin": 5.0,
            "function_prior_bonus": 10.0,
            "cross_track_margin": 10.0,
            "unhinted_min_score": 55.0,
            "fuzzy_metric": "min(token_set_ratio, token_sort_ratio)",
        },
        "dev_set": {"file": "tests/fixtures/role_resolution_dev_cases.json", "size": len(dev)},
        "baseline_at_chosen_values": _grade(dev),
        "invariant_violations_at_chosen_values": _invariant_violations(invariants),
        "pair_table": pair_table(),
        "experiments": experiments,
        "notes": [
            "Held-out set is deliberately not read here.",
            "E1 is the only experiment with a gradient on this dev set: track precision "
            "is 1.0 at 85-90 and falls to 0.978 at 92 and 0.957 at 95, because rejected "
            "fuzzy matches fall through to the skills tier and land on a neighbouring "
            "track. 90 is chosen as the highest value that keeps precision at 1.0, which "
            "is also the lowest value that rejects the 87.7 SDE-vs-manager pair.",
            "E2, E3 and E4 are flat here. That is a finding, not a bug in the sweep: the "
            "dev titles that reach those code paths are already decided by an exact or "
            "normalized alias, so those three constants are justified by the pair table "
            "and by the design argument (a prior worth about one YoE step) rather than by "
            "a metric gradient. Re-run this sweep once the editorial queue has real "
            "post-fix misses to add.",
            "Overrides are applied by patching role_resolution.get_settings rather than "
            "os.environ, because app.config.get_settings is lru_cached: mutating the "
            "environment mid-process changes nothing unless the cache is cleared, which "
            "would silently flatten every row of this report.",
            "token_set_ratio alone scores a one-word alias base 100 against any title "
            "containing it, so the accepted score is min(token_set_ratio, token_sort_ratio).",
            "Dev-set metrics are flat across most of E1-E4 because the dev titles are "
            "dominated by exact and normalized alias hits; the sweep's job is to show "
            "which values break something, and none of the listed ones do except where "
            "the table says so.",
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sweep", action="store_true", help="run experiments E1-E4")
    parser.add_argument("--pairs", action="store_true", help="print the pair ratio table only")
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    args = parser.parse_args()

    _catalogs()

    if args.pairs and not args.sweep:
        for row in pair_table():
            print(
                f"set={row['token_set_ratio']:6.1f} sort={row['token_sort_ratio']:6.1f} "
                f"min={row['composite_min']:6.1f}  {row['a']!r} vs {row['b']!r}  # {row['expectation']}"
            )
        return 0

    report = sweep()
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
        f.write("\n")
    print(f"wrote {out}")
    print(json.dumps(report["baseline_at_chosen_values"], indent=2))
    print(f"target-leg invariant violations: {report['invariant_violations_at_chosen_values']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
