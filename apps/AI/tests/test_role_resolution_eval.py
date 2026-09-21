"""Graded evaluation of role resolution against frozen fixture sets.

The thresholds here are asserted, not merely reported — a spec whose metrics
live only in a document is a spec nobody notices breaking. Track is graded
strictly (a title names a track unambiguously); the ordinal is graded against an
allowed set, because two reviewers will disagree about sde_2 vs sde_3 for the
same words.
"""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any, Dict, List

import pytest

from app.services.skills.loader import load_skills_from_json
from app.services.taxonomy.loader import get_alias_base_index, load_taxonomy_from_json, lookup_level
from app.services.taxonomy.role_level_skills_loader import (
    get_level_skill_expectations,
    load_role_level_skills_from_json,
)
from app.services.taxonomy.role_resolution import resolve_profile_roles, resolve_role_with_skills

_FIXTURES = Path(__file__).parent / "fixtures"

# From 01.overview.md section 3. Change these only with a sweep report to cite.
MIN_RESOLUTION_RATE = 0.95
MIN_TRACK_PRECISION = 0.98
MIN_ORDINAL_ACCURACY = 0.85
LATENCY_P95_MS = 5.0

ONBOARDING_FUNCTIONS = [
    "Product Management",
    "Engineering",
    "Data",
    "Design",
    "Marketing",
    "Finance",
    "HR",
    "Legal",
    "Operations",
    "Sales",
]


def _load(name: str) -> List[Dict[str, Any]]:
    with (_FIXTURES / name).open(encoding="utf-8") as f:
        data = json.load(f)
    assert isinstance(data, list) and data
    return data


DEV_CASES = _load("role_resolution_dev_cases.json")
EVAL_CASES = _load("role_resolution_eval_cases.json")
INVARIANTS = _load("role_resolution_invariants.json")


@pytest.fixture(autouse=True)
def _catalogs() -> None:
    load_taxonomy_from_json()
    load_skills_from_json()
    load_role_level_skills_from_json()


def _resolve(case: Dict[str, Any]):
    return resolve_role_with_skills(
        case["title"],
        case.get("skills") or [],
        years_experience=case.get("years_experience"),
        industry=case.get("industry"),
        professional_function=case.get("professional_function"),
        is_current_leg=bool(case.get("is_current_leg", True)),
    )


def _grade(cases: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Grade a set, excluding cases labelled with a known heuristic limitation.

    Those are kept in the fixtures with their true labels and audited separately
    by ``test_known_limitations_are_still_exactly_these`` — excluding them here
    stops a documented gap from being silently relabelled into a pass, while
    still failing the moment the gap moves.
    """
    resolved = 0
    track_hits = 0
    ordinal_hits = 0
    track_misses: List[str] = []
    ordinal_misses: List[str] = []
    cases = [c for c in cases if not c.get("known_limitation")]
    for case in cases:
        result = _resolve(case)
        if result is None:
            continue
        resolved += 1
        if result.level.track_id == case["expected_track_id"]:
            track_hits += 1
        else:
            track_misses.append(f"{case['id']}: {result.level.track_id} != {case['expected_track_id']}")
        if result.level.level_id in case["expected_level_ids_allowed"]:
            ordinal_hits += 1
        else:
            ordinal_misses.append(f"{case['id']}: {result.level.level_id}")
    return {
        "total": len(cases),
        "resolved": resolved,
        "resolution_rate": resolved / len(cases),
        "track_precision": (track_hits / resolved) if resolved else 0.0,
        "ordinal_accuracy": (ordinal_hits / resolved) if resolved else 0.0,
        "track_misses": track_misses,
        "ordinal_misses": ordinal_misses,
        "unresolved": [c["id"] for c in cases if _resolve(c) is None],
    }


def test_held_out_metrics_meet_thresholds() -> None:
    m = _grade(EVAL_CASES)
    assert m["resolution_rate"] >= MIN_RESOLUTION_RATE, (
        f"resolution rate {m['resolution_rate']:.3f}; unresolved={m['unresolved']}"
    )
    assert m["track_precision"] >= MIN_TRACK_PRECISION, m["track_misses"]
    assert m["ordinal_accuracy"] >= MIN_ORDINAL_ACCURACY, m["ordinal_misses"]


def test_dev_metrics_meet_thresholds() -> None:
    m = _grade(DEV_CASES)
    assert m["resolution_rate"] >= MIN_RESOLUTION_RATE, (
        f"resolution rate {m['resolution_rate']:.3f}; unresolved={m['unresolved']}"
    )
    assert m["track_precision"] >= MIN_TRACK_PRECISION, m["track_misses"]
    assert m["ordinal_accuracy"] >= MIN_ORDINAL_ACCURACY, m["ordinal_misses"]


def test_known_limitations_are_still_exactly_these() -> None:
    """The documented gaps must neither grow nor quietly disappear.

    Each of these is a limitation of `_infer_track_id`, which classifies by
    substring and is out of scope for this phase. If one starts passing, delete
    the `known_limitation` field so the case is graded again.
    """
    still_failing = []
    now_passing = []
    for case in DEV_CASES + EVAL_CASES:
        if not case.get("known_limitation"):
            continue
        result = _resolve(case)
        if result is not None and result.level.track_id == case["expected_track_id"]:
            now_passing.append(case["id"])
        else:
            still_failing.append(case["id"])
    assert not now_passing, (
        f"these no longer fail — drop their known_limitation field: {now_passing}"
    )
    assert still_failing, "no known-limitation cases left; remove this test"


def test_target_leg_invariants_hold_completely() -> None:
    """100%, not 99%: an aspirational goal resolving to the user's own level is
    silent nonsense.

    Each case now declares ``expect_target_level_id`` explicitly. It is ``null``
    for the titles that must stay unresolved -- CEO, CFO, COO, Founder,
    "Chief Banana Officer" and the rest, which belong to no ladder the taxonomy
    models -- and the exact exec level for CTO and Chief Product Officer, which
    became real taxonomy levels rather than aspirational strings.

    Naming the expected level is STRICTER than the old `is None`: that assertion
    passed as long as nothing resolved, so it could not have caught CTO
    resolving to the *wrong* level. This one does.
    """
    failures = []
    for case in INVARIANTS:
        roles = resolve_profile_roles(
            "SDE",
            case["title"],
            skill_keys=case.get("skills") or [],
            years_experience=case.get("years_experience"),
            industry=case.get("industry"),
            professional_function=case.get("professional_function"),
        )
        expected = case.get("expect_target_level_id")
        actual = roles.target.level_id if roles.target else None
        if actual != expected:
            failures.append(f"{case['title']}: expected {expected!r}, got {actual!r}")
    assert not failures, failures


def test_resolution_is_invariant_to_the_function_dropdown() -> None:
    """The bug in one line: the specialisation dropdown must not decide the current role.

    The prior may break a tie, so this is asserted only for cases whose titles
    name a track outright — which is every case flagged function_invariant.
    """
    failures = []
    for case in DEV_CASES + EVAL_CASES:
        if not case.get("function_invariant"):
            continue
        seen = set()
        for function in ONBOARDING_FUNCTIONS:
            probe = dict(case, professional_function=function)
            result = _resolve(probe)
            seen.add(result.level.level_id if result else None)
        if len(seen) > 1:
            failures.append(f"{case['id']}: {sorted(str(s) for s in seen)}")
    assert not failures, failures


def test_all_aliases_still_resolve_exact() -> None:
    """Every alias in the taxonomy resolves to its own level. The regression floor."""
    from app.services.taxonomy import loader

    load_taxonomy_from_json()
    failures = []
    for level in loader._LEVEL_BY_ID.values():
        for alias in level.aliases:
            hit = lookup_level(alias)
            if hit is None or hit.level_id != level.level_id:
                failures.append(f"{alias!r} -> {hit.level_id if hit else None}, expected {level.level_id}")
    assert not failures, failures


def test_every_taxonomy_level_has_skill_expectations() -> None:
    """A level that resolves but has no expectations produces `no_expected_skills`."""
    from app.services.taxonomy import loader

    load_taxonomy_from_json()
    load_role_level_skills_from_json()
    missing = [
        level_id
        for level_id in loader._LEVEL_BY_ID
        if not get_level_skill_expectations(level_id)
    ]
    assert not missing, missing


def test_resolution_end_to_end_produces_a_question() -> None:
    """A profile that used to yield a null current level now yields a usable one.

    "Usable" is the real bar: the backend needs role_level_skills rows for the
    resolved level, or /api/baseline/next answers `no_expected_skills` instead of
    a question.
    """
    roles = resolve_profile_roles(
        "SDE",
        "Engineering Manager",
        skill_keys=["python", "javascript", "problem_solving"],
        years_experience=3,
        industry="Technology",
        professional_function="Product Management",
    )
    assert roles.start is not None
    assert get_level_skill_expectations(roles.start.level_id)


def test_resolver_latency_stays_under_the_ceiling() -> None:
    """No network, no DB — p95 per call over the whole alias surface."""
    titles = sorted(get_alias_base_index())
    skills = ["python", "javascript", "problem_solving"]
    # Warm the caches so this measures resolution, not first load.
    resolve_role_with_skills(titles[0], skills, is_current_leg=True)

    durations = []
    for title in titles * 3:
        start = time.perf_counter()
        resolve_role_with_skills(title, skills, years_experience=4, is_current_leg=True)
        durations.append((time.perf_counter() - start) * 1000.0)

    durations.sort()
    p95 = durations[int(len(durations) * 0.95)]
    assert p95 < LATENCY_P95_MS, f"p95 {p95:.2f}ms over {len(durations)} calls"


def test_resolver_makes_no_network_or_db_calls(monkeypatch: pytest.MonkeyPatch) -> None:
    import socket

    def _boom(*_args: Any, **_kwargs: Any):
        raise AssertionError("role resolution attempted a network call")

    monkeypatch.setattr(socket.socket, "connect", _boom)
    resolved = resolve_role_with_skills(
        "SDE", ["python"], years_experience=3, is_current_leg=True
    )
    assert resolved is not None
