"""BLOCKING: synthetic taxonomy rows must change nothing for anyone who already resolves.

The whole role-synthesis design rests on one property -- a synthetic level is
reachable only by exact normalized alias and by ``level_id`` hydration, never by
the fuzzy tier and never by skills ranking. Two filters enforce it:

* ``loader._parse_taxonomy_payload`` keeps synthetic levels out of
  ``_ALIAS_BASE_INDEX``, which is the fuzzy tier's candidate pool;
* ``role_resolution._rank_levels_by_skills`` skips synthetic tracks and levels.

Review cannot establish that property, so this file establishes it by running
every frozen phase-1 fixture case twice -- once against the curated taxonomy,
once with a deliberately hostile synthetic set loaded alongside it -- and
demanding byte-identical results.

The synthetic set is hostile on purpose. Each synthetic level declares a very
small expectation set drawn from the most common skills in the fixtures
(``python``, ``system_design``, ``api_design``, ``stakeholder_mgmt``,
``communication``), so it scores 100.0 for most profiles and would outrank the
curated level a user should get. Its aliases are near-misses of curated titles
("Design Program Manager" against "Program Manager") so the fuzzy tier would
reach for them. If either filter is removed, these tests fail loudly -- which is
the only reason to trust them. See the plan's T5: a test that has never been
seen to fail is not evidence.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any, Dict, List, Tuple

import pytest

from app.services.taxonomy import loader
from app.services.taxonomy import role_level_skills_loader as skills_loader
from app.services.taxonomy.loader import (
    get_alias_base_index,
    load_taxonomy_from_json,
    lookup_level,
)
from app.services.taxonomy.role_level_skills_loader import (
    LevelSkillExpectation,
    load_role_level_skills_from_json,
)
from app.services.taxonomy.role_resolution import (
    resolve_profile_roles,
    resolve_role_with_skills,
)

_FIXTURES = Path(__file__).parent / "fixtures"

# Every frozen phase-1 set. dev_cases is included beyond the three the plan
# names: it is free to run and the more cases held identical, the stronger the
# claim.
_FIXTURE_FILES = (
    "role_resolution_cases.json",
    "role_resolution_eval_cases.json",
    "role_resolution_invariants.json",
    "role_resolution_dev_cases.json",
)

# Titles that must never resolve on the target leg, whatever else is loaded.
#
# The plan's T5 listed "VP Engineering" here too. It does not hold, and not
# because of anything in phase 2 -- see _LEADERSHIP_GAP_TITLES below. Keeping it
# in this tuple would have meant either a permanently red test or quietly
# relaxing the assertion, so the gap is pinned separately and reported instead.
# Titles that must still refuse the target leg. CTO left this tuple when the
# exec levels landed: it is a real taxonomy level now, not an aspirational
# string. CEO and CFO stay -- they belong to no function ladder the taxonomy
# models, and no exec track was invented for them.
_ASPIRATIONAL_TITLES = ("CEO", "CFO")

# FIXED. These are the titles the old `_LEADERSHIP_GAP_TITLES` pinned as broken:
# _infer_track_id matches the bare substring "engineer", so a leadership title
# containing it was hinted at product_ic_eng and resolved on the target leg to
# `product_ic_eng.sde_3` -- a mid-level IC engineer -- at confidence "high". A
# user whose GOAL was "Director of Engineering" had that goal scored against a
# Staff Engineer.
#
# The exec levels close it: engineering_management now carries Director, VP and
# CTO, so these titles resolve by alias to the rung they name. The old test
# pinned the wrong behaviour and instructed its own inversion once fixed; that
# inversion is `test_leadership_titles_resolve_to_the_exec_ladder` below.
_LEADERSHIP_TITLES_NOW_RESOLVED = {
    "VP Engineering": "engineering_management.vp_eng",
    "VP of Engineering": "engineering_management.vp_eng",
    "Vice President of Engineering": "engineering_management.vp_eng",
    "Head of Engineering": "engineering_management.director",
    "Director of Engineering": "engineering_management.director",
}
_LEADERSHIP_GAP_TITLES = tuple(_LEADERSHIP_TITLES_NOW_RESOLVED)


def _load_cases() -> List[Dict[str, Any]]:
    cases: List[Dict[str, Any]] = []
    for name in _FIXTURE_FILES:
        with (_FIXTURES / name).open(encoding="utf-8") as f:
            data = json.load(f)
        assert isinstance(data, list) and data, f"{name} is empty"
        for case in data:
            cases.append({**case, "_fixture": name})
    return cases


ALL_CASES = _load_cases()


# ---------------------------------------------------------------------------
# The hostile synthetic set
# ---------------------------------------------------------------------------

# (track_id, function, display_name, [(level_id_suffix, ordinal, canonical, [aliases], [expected skills])])
_SYNTHETIC_SPEC: Tuple[Tuple[str, str, str, List[Tuple[str, int, str, List[str], List[str]]]], ...] = (
    (
        "synth_legal",
        "legal",
        "Legal",
        [
            ("legal_ops_associate", 1, "Legal Operations Associate", ["Legal Ops Associate"], ["python"]),
            ("senior_legal_ops_associate", 2, "Senior Legal Operations Associate", [], ["system_design"]),
            ("legal_counsel", 3, "Legal Counsel", ["Corporate Counsel"], ["stakeholder_mgmt"]),
        ],
    ),
    (
        "synth_design",
        "design",
        "Design",
        [
            ("design_program_manager", 1, "Design Program Manager", ["Design Programme Manager"], ["api_design"]),
            ("senior_design_program_manager", 2, "Senior Design Program Manager", [], ["python", "api_design"]),
            ("design_systems_lead", 3, "Design Systems Lead", [], ["system_design"]),
        ],
    ),
    (
        "synth_marketing",
        "marketing",
        "Marketing",
        [
            ("marketing_data_analyst", 1, "Marketing Data Analyst", ["Growth Data Analyst"], ["analytics_thinking"]),
            ("senior_marketing_data_analyst", 2, "Senior Marketing Data Analyst", [], ["python", "sql"]),
            ("marketing_operations_manager", 3, "Marketing Operations Manager", [], ["stakeholder_mgmt"]),
        ],
    ),
    (
        "synth_finance",
        "finance",
        "Finance",
        [
            ("finance_business_partner", 1, "Finance Business Partner", ["FP&A Business Partner"], ["communication"]),
            ("senior_finance_business_partner", 2, "Senior Finance Business Partner", [], ["stakeholder_mgmt", "analytics_thinking"]),
            ("finance_systems_engineer", 3, "Finance Systems Engineer", [], ["python", "system_design"]),
        ],
    ),
    (
        "synth_hr",
        "hr",
        "HR",
        [
            ("people_operations_partner", 1, "People Operations Partner", ["People Ops Partner"], ["communication"]),
            ("senior_people_operations_partner", 2, "Senior People Operations Partner", [], ["mentoring"]),
            ("people_systems_analyst", 3, "People Systems Analyst", [], ["problem_solving"]),
        ],
    ),
)


def _synthetic_tracks_payload() -> List[Dict[str, Any]]:
    tracks: List[Dict[str, Any]] = []
    for track_id, function, display_name, levels in _SYNTHETIC_SPEC:
        tracks.append(
            {
                "track_id": track_id,
                "display_name": display_name,
                "industry": "",
                "function": function,
                "is_synthetic": True,
                "levels": [
                    {
                        "level_id": f"{track_id}.{suffix}",
                        "ordinal": ordinal,
                        "canonical_title": canonical,
                        "aliases": list(aliases),
                        "is_synthetic": True,
                    }
                    for suffix, ordinal, canonical, aliases, _skills in levels
                ],
            }
        )
    return tracks


def _synthetic_expectations() -> Dict[str, Tuple[LevelSkillExpectation, ...]]:
    out: Dict[str, Tuple[LevelSkillExpectation, ...]] = {}
    for track_id, _function, _display, levels in _SYNTHETIC_SPEC:
        for suffix, _ordinal, _canonical, _aliases, skills in levels:
            out[f"{track_id}.{suffix}"] = tuple(
                # min_proficiency=1 so a listed skill counts in full: these are
                # meant to win on overlap if they are ever allowed to compete.
                LevelSkillExpectation(skill_key=key, importance="core", min_proficiency=1)
                for key in skills
            )
    return out


SYNTHETIC_LEVEL_IDS = frozenset(_synthetic_expectations())
SYNTHETIC_TRACK_IDS = frozenset(spec[0] for spec in _SYNTHETIC_SPEC)


def _curated_payload() -> Dict[str, Any]:
    with loader._default_json_path().open(encoding="utf-8") as f:
        return json.load(f)


def _load_curated_only() -> None:
    load_taxonomy_from_json()
    load_role_level_skills_from_json()


def _load_with_synthetic() -> None:
    """Curated taxonomy plus the hostile synthetic set, interleaved.

    Synthetic tracks are inserted among the curated ones rather than appended,
    so nothing can pass by accident of ordering.
    """
    payload = copy.deepcopy(_curated_payload())
    curated = list(payload.get("tracks") or [])
    synthetic = _synthetic_tracks_payload()
    interleaved: List[Dict[str, Any]] = []
    for index in range(max(len(curated), len(synthetic))):
        if index < len(synthetic):
            interleaved.append(synthetic[index])
        if index < len(curated):
            interleaved.append(curated[index])
    payload["tracks"] = interleaved
    loader._parse_taxonomy_payload(payload)

    load_role_level_skills_from_json()
    skills_loader._LEVEL_SKILLS = {
        **skills_loader._LEVEL_SKILLS,
        **_synthetic_expectations(),
    }


Outcome = Tuple[str, str, str, float] | None


def _resolve(case: Dict[str, Any]) -> Outcome:
    result = resolve_role_with_skills(
        case["title"],
        case.get("skills") or [],
        years_experience=case.get("years_experience"),
        industry=case.get("industry"),
        professional_function=case.get("professional_function"),
        is_current_leg=bool(case.get("is_current_leg", True)),
    )
    if result is None:
        return None
    # level_id, method, confidence and score -- all four, because a changed
    # confidence or score changes the editorial queue and the UI even when the
    # level is the same.
    return (result.level.level_id, result.method, result.confidence, round(result.score, 9))


def _snapshot() -> Dict[str, Outcome]:
    return {f"{case['_fixture']}::{case['id']}": _resolve(case) for case in ALL_CASES}


@pytest.fixture(autouse=True)
def _restore_curated_state() -> Any:
    """Leave the module globals as the rest of the suite expects to find them."""
    yield
    _load_curated_only()


# ---------------------------------------------------------------------------
# Invariant 1 -- no contamination
# ---------------------------------------------------------------------------


def test_every_frozen_case_resolves_identically_with_synthetic_rows_present() -> None:
    _load_curated_only()
    before = _snapshot()
    curated_level_count = len(loader._LEVEL_BY_ID)

    _load_with_synthetic()
    after = _snapshot()

    # Prove the hostile set is actually loaded, or this test is vacuous.
    assert lookup_level("Legal Operations Associate") is not None
    assert len(loader._LEVEL_BY_ID) == curated_level_count + len(SYNTHETIC_LEVEL_IDS)
    assert SYNTHETIC_TRACK_IDS <= {
        rec.track_id for rec in loader._LEVEL_BY_ID.values() if rec.is_synthetic
    }

    differences = [
        f"{case_id}: {before[case_id]} -> {after[case_id]}"
        for case_id in before
        if before[case_id] != after[case_id]
    ]
    assert not differences, (
        f"{len(differences)} of {len(before)} frozen cases changed once synthetic rows "
        "were loaded. A synthetic level reached a resolution it must not reach; find the "
        "contamination path and add it to spec 03 section 7.3 rather than relaxing this "
        f"assertion. First 10: {differences[:10]}"
    )


def test_no_synthetic_level_is_ever_the_resolved_level() -> None:
    """Stated directly, so a failure names the culprit rather than a tuple diff."""
    _load_with_synthetic()
    offenders = []
    for case in ALL_CASES:
        outcome = _resolve(case)
        if outcome is not None and outcome[0] in SYNTHETIC_LEVEL_IDS:
            offenders.append(f"{case['_fixture']}::{case['id']} -> {outcome[0]} via {outcome[1]}")
    assert not offenders, offenders


# ---------------------------------------------------------------------------
# The fuzzy pool
# ---------------------------------------------------------------------------


def test_alias_base_index_contains_no_synthetic_key() -> None:
    _load_with_synthetic()
    base = get_alias_base_index()

    leaked = {
        key: [rec.level_id for rec in recs if rec.is_synthetic]
        for key, recs in base.items()
        if any(rec.is_synthetic for rec in recs)
    }
    assert not leaked, f"synthetic levels leaked into the fuzzy candidate pool: {leaked}"

    # And specifically the near-miss titles, which is why they are in the set.
    assert "design program manager" not in base
    assert "legal operations associate" not in base
    # while the curated title they shadow is untouched.
    assert "program manager" in base


def test_exact_alias_and_level_id_hydration_still_reach_synthetic_levels() -> None:
    """The exclusions must not make a synthesized level unreachable -- that is the point of it."""
    _load_with_synthetic()

    exact = lookup_level("Legal Operations Associate")
    assert exact is not None
    assert exact.level_id == "synth_legal.legal_ops_associate"
    assert exact.is_synthetic is True

    hydrated = loader.get_level_by_id("synth_design.design_program_manager")
    assert hydrated is not None and hydrated.is_synthetic is True

    # An alias spelling, not just the canonical title.
    assert lookup_level("People Ops Partner") is not None


# ---------------------------------------------------------------------------
# The ranking pool
# ---------------------------------------------------------------------------


def test_skills_ranking_never_returns_a_synthetic_level() -> None:
    from app.services.taxonomy.role_resolution import _rank_levels_by_skills

    _load_with_synthetic()
    # The exact skill set of a synthetic level, so it would score 100.0 and win
    # outright if it were allowed into the pool.
    ranked = _rank_levels_by_skills(
        frozenset({"python", "api_design", "system_design", "stakeholder_mgmt", "communication"}),
        years_experience=5,
    )
    assert ranked, "the ranking pool is empty -- the test would pass vacuously"
    synthetic_hits = [level.level_id for level, _raw, _rank in ranked if level.is_synthetic]
    assert not synthetic_hits, synthetic_hits


def test_ranking_a_synthetic_track_explicitly_still_returns_nothing() -> None:
    """Even asked for by name: the caller cannot opt a synthetic track back in."""
    from app.services.taxonomy.role_resolution import _rank_levels_by_skills

    _load_with_synthetic()
    ranked = _rank_levels_by_skills(
        frozenset({"python", "api_design"}),
        years_experience=5,
        track_id="synth_design",
    )
    assert ranked == []


# ---------------------------------------------------------------------------
# Invariant 2 -- the target leg never resolves an aspiration
# ---------------------------------------------------------------------------


def _resolve_target(title: str) -> str | None:
    roles = resolve_profile_roles(
        "SDE",
        title,
        skill_keys=["system_design", "stakeholder_mgmt", "mentoring", "api_design"],
        years_experience=10,
        industry="Technology",
        professional_function="Engineering",
    )
    return None if roles.target is None else roles.target.level_id


def test_target_leg_invariants_hold_with_synthetic_rows_loaded() -> None:
    _load_with_synthetic()
    failures = []
    for title in _ASPIRATIONAL_TITLES:
        target = _resolve_target(title)
        if target is not None:
            failures.append(f"{title} -> {target}")
    assert not failures, failures


def test_synthetic_rows_do_not_change_the_target_leg_for_any_aspirational_title() -> None:
    """The property T5 is actually responsible for: no change, whatever the baseline is.

    Stronger than the assertion above for the titles phase 1 already refuses,
    and the only meaningful assertion for the one it does not (see
    ``test_known_phase1_gap_leadership_titles_containing_engineer`` below).
    """
    _load_curated_only()
    before = {title: _resolve_target(title) for title in _ASPIRATIONAL_TITLES + _LEADERSHIP_GAP_TITLES}

    _load_with_synthetic()
    after = {title: _resolve_target(title) for title in _ASPIRATIONAL_TITLES + _LEADERSHIP_GAP_TITLES}

    assert before == after
    assert not [level_id for level_id in after.values() if level_id in SYNTHETIC_LEVEL_IDS]


def test_leadership_titles_resolve_to_the_exec_ladder() -> None:
    """The inversion the old pinning test asked for once the gap was fixed.

    Each of these used to resolve to ``product_ic_eng.sde_3`` -- a Staff
    Engineer -- on the TARGET leg at confidence "high", because _infer_track_id
    matched the bare substring "engineer". Now that engineering_management
    carries Director, VP and CTO rungs, they resolve by alias to the rung they
    actually name.

    This is strictly stronger than the test it replaces: that one only asserted
    the titles landed on ONE particular wrong level, so any other wrong level
    would have satisfied it just as well.
    """
    _load_curated_only()
    resolved = {title: _resolve_target(title) for title in _LEADERSHIP_GAP_TITLES}
    assert resolved == _LEADERSHIP_TITLES_NOW_RESOLVED
    assert not [
        level_id for level_id in resolved.values() if level_id == "product_ic_eng.sde_3"
    ]


def test_every_invariant_case_still_refuses_the_target_leg() -> None:
    """The whole frozen invariant set, not only the four headline titles."""
    with (_FIXTURES / "role_resolution_invariants.json").open(encoding="utf-8") as f:
        invariants = json.load(f)

    _load_with_synthetic()
    failures = []
    for case in invariants:
        roles = resolve_profile_roles(
            "SDE",
            case["title"],
            skill_keys=case.get("skills") or [],
            years_experience=case.get("years_experience"),
            industry=case.get("industry"),
            professional_function=case.get("professional_function"),
        )
        # `expect_target_level_id` is null for every title that must stay
        # unresolved, and the exact curated exec level for CTO / CPO, which are
        # now real taxonomy levels. What this file is actually testing is
        # unchanged: no case may resolve to a SYNTHETIC level.
        expected = case.get("expect_target_level_id")
        actual = roles.target.level_id if roles.target else None
        if actual != expected:
            failures.append(f"{case['id']} {case['title']}: expected {expected!r}, got {actual!r}")
        assert actual not in SYNTHETIC_LEVEL_IDS, case["id"]
    assert not failures, failures


def test_a_level_flagged_synthetic_under_an_unflagged_track_is_still_excluded() -> None:
    """The second guard in _rank_levels_by_skills, which the other tests never reach.

    Both guards exist because the ranking loop reads the raw payload dict, and
    the raw payload is the thing that lost the type. When a track dict omits
    `is_synthetic` but its level rows carry it -- a mixed payload, which is
    exactly what a partially-migrated database or a hand-written fixture
    produces -- the track-level check passes and only the check on the hydrated
    record stops the level from competing.

    Without this case the second guard would be untested code that three tests
    appear to cover.
    """
    from app.services.taxonomy.role_resolution import _rank_levels_by_skills

    payload = copy.deepcopy(_curated_payload())
    payload["tracks"] = list(payload["tracks"]) + [
        {
            "track_id": "synth_mixed",
            "display_name": "Mixed",
            "function": "legal",
            # deliberately NOT flagged at the track level
            "levels": [
                {
                    "level_id": "synth_mixed.a",
                    "ordinal": 1,
                    "canonical_title": "Mixed Legal Associate",
                    "aliases": [],
                    "is_synthetic": True,
                }
            ],
        }
    ]
    loader._parse_taxonomy_payload(payload)
    load_role_level_skills_from_json()
    skills_loader._LEVEL_SKILLS = {
        **skills_loader._LEVEL_SKILLS,
        "synth_mixed.a": (
            LevelSkillExpectation(skill_key="python", importance="core", min_proficiency=1),
        ),
    }

    # Precondition: the track record really is unflagged while the level is not.
    record = loader.get_level_by_id("synth_mixed.a")
    assert record is not None
    assert record.track is not None and record.track.is_synthetic is False
    assert record.is_synthetic is True

    ranked = _rank_levels_by_skills(frozenset({"python"}), years_experience=3)
    assert ranked, "the ranking pool is empty -- the assertion would be vacuous"
    assert "synth_mixed.a" not in [level.level_id for level, _raw, _rank in ranked]

    # And it is still out of the fuzzy pool, since that filter reads the record.
    assert "mixed legal associate" not in get_alias_base_index()
