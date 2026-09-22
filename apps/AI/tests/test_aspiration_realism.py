"""Unit tests for Gap 4/13 aspiration realism scorer."""

from __future__ import annotations

from app.config import Settings
from app.internal_trajectory_schemas import GeneratePathsResponse
from app.services.aspiration_realism import (
    _is_usable_nearer_step,
    assess_aspiration_realism,
    format_months_as_timeline_label,
    heuristic_next_role_title,
    parse_timeline_to_months,
)
from app.services.bff_trajectory_catalog import ProfileFields
from app.services.taxonomy.loader import load_taxonomy_from_json
from tests.conftest import make_trajectory_item


def _settings(**overrides: float) -> Settings:
    base = {
        "aspiration_realism_trigger_score": 40.0,
        "aspiration_realism_max_levels_per_year": 1.0,
        "aspiration_realism_domain_switch_min_years": 3.0,
    }
    base.update(overrides)
    return Settings(**base)


def test_parse_timeline_years_and_months() -> None:
    assert parse_timeline_to_months("2 years") == 24
    assert parse_timeline_to_months("18 months") == 18
    assert parse_timeline_to_months("2-3 years") == 36
    assert parse_timeline_to_months("2") == 24
    assert parse_timeline_to_months("") is None
    assert parse_timeline_to_months(None) is None


def test_format_months_as_timeline_label() -> None:
    assert format_months_as_timeline_label(120, 180) == "10-15 years"
    assert format_months_as_timeline_label(24, 36) == "2-3 years"
    assert format_months_as_timeline_label(6, 6) == "6 months"
    assert format_months_as_timeline_label(12, 12) == "1 year"


def test_heuristic_next_role_is_never_placeholder() -> None:
    assert heuristic_next_role_title("Junior Nurse", "Neurosurgeon") == "Staff Nurse"
    assert heuristic_next_role_title("Intern Software Engineer", "CTO") == (
        "Junior Software Engineer"
    )
    assert "your next role" not in heuristic_next_role_title("SDE", "CFO").lower()


def test_nurse_to_neurosurgeon_names_a_real_next_role() -> None:
    """The heuristic must still name a concrete role for an unresolvable pair.

    What this test no longer asserts: that the deterministic path also produces
    a *selectable* ``suggestedNearTermTargets`` entry for it. Neither leg
    resolves, so the taxonomy has nothing to offer and that list is genuinely
    empty here -- naming the step is the most this path can honestly do. The
    selectable-target assertion has moved, unweakened, to
    ``test_aspiration_realism_llm.py::
    test_an_unresolvable_pair_still_gets_a_selectable_nearer_step``, which
    exercises the decider that can actually satisfy it.
    """
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Junior Nurse",
        target_role="Neurosurgeon",
        years_experience=1,
        target_timeline="3 years",
    )
    result = assess_aspiration_realism(profile, catalog_items=[], settings=_settings())
    assert result["realisticNearestStep"]
    assert result["realisticNearestStep"].lower() != "your next role"
    assert "nurse" in result["realisticNearestStep"].lower() or result[
        "realisticNearestStep"
    ] != profile.current_role


def test_nearer_goal_is_not_the_same_as_the_stated_target() -> None:
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Product Manager",
        target_role="Senior Product Manager",
        years_experience=4,
        target_timeline="2 years",
    )
    result = assess_aspiration_realism(profile, catalog_items=[], settings=_settings())
    for row in result["suggestedNearTermTargets"]:
        assert row["title"].strip().lower() != "senior product manager"


def test_junior_to_ceo_triggers_reality_check() -> None:
    """The failure floor must still fire on an obvious overreach.

    Kept as deterministic coverage on purpose: this is the answer the Riser
    gets when the LLM errors, times out, or exhausts schema reflection, so it
    has to stay correct. The ``suggestedNearTermTargets`` assertion that used
    to sit here has moved to the decider tests -- see the note on
    ``test_nurse_to_neurosurgeon_names_a_real_next_role``.
    """
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Junior Developer",
        target_role="CEO",
        years_experience=1,
        target_timeline="2 years",
        skills=("JavaScript",),
    )
    result = assess_aspiration_realism(profile, catalog_items=[], settings=_settings())
    assert result["requiresRealityCheck"] is True
    assert result["aspirationRealismScore"] < 40
    assert result["edgeScenario"] in (
        "unrealistic_timeline",
        "unrealistic_domain_switch",
        "non_standard_target_role",
    )
    assert result["realisticNearestStep"]
    assert result["typicalTimelineLabel"]
    assert result["achievedInTimelinePctLabel"] == "2-3%"


def test_sde1_to_sde2_realistic() -> None:
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="SDE-2",
        years_experience=2,
        target_timeline="2 years",
        skills=("Python",),
    )
    catalog = [
        make_trajectory_item(
            trajectory_id="traj_sde1_sde2",
            title="SDE-1 to SDE-2",
            start_title="Software Engineer I",
            target_title="Senior Software Engineer",
            document={
                "start_level_id": "product_ic_eng.sde_1",
                "target_level_id": "product_ic_eng.sde_2",
                "total_duration_months_min": 18,
                "total_duration_months_max": 36,
            },
        )
    ]
    result = assess_aspiration_realism(
        profile,
        catalog_items=catalog,
        settings=_settings(),
    )
    assert result["requiresRealityCheck"] is False
    assert result["aspirationRealismScore"] >= 40
    assert result["edgeScenario"] is None
    assert result["signals"]["domainSwitch"] is False


def test_em_to_staff_reverse_transition() -> None:
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Engineering Manager",
        target_role="Staff Engineer",
        years_experience=8,
        target_timeline="2 years",
    )
    result = assess_aspiration_realism(profile, catalog_items=[], settings=_settings())
    assert result["edgeScenario"] == "reverse_transition"
    assert result["aspirationRealismScore"] <= 55


def test_sde_to_cfo_in_three_years_triggers_reality_check() -> None:
    """Unknown finance target must not be treated as a nearby engineering hop."""
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="CFO",
        years_experience=3,
        target_timeline="3 years",
        skills=("java", "python", "react"),
        industry="Technology",
        movement_type="switch_careers",
    )
    result = assess_aspiration_realism(profile, catalog_items=[], settings=_settings())
    assert result["requiresRealityCheck"] is True
    assert result["aspirationRealismScore"] < 40
    assert result["signals"]["domainSwitch"] is False
    assert result["edgeScenario"] in (
        "unrealistic_timeline",
        "non_standard_target_role",
    )


def test_unresolved_target_non_standard() -> None:
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Climate Tech Product Leader",
        years_experience=3,
        target_timeline="5 years",
    )
    result = assess_aspiration_realism(profile, catalog_items=[], settings=_settings())
    assert result["edgeScenario"] == "non_standard_target_role"
    assert result["signals"]["levelDistance"] >= 1


def test_catalog_grounding_overrides_estimate() -> None:
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Staff Engineer",
        years_experience=3,
        target_timeline="1 year",
    )
    catalog = [
        make_trajectory_item(
            trajectory_id="traj_staff",
            title="SDE-1 to Staff",
            start_title="Software Engineer I",
            target_title="Staff Engineer",
            document={
                "start_level_id": "product_ic_eng.sde_1",
                "target_level_id": "product_ic_eng.sde_3",
                "total_duration_months_min": 48,
                "total_duration_months_max": 72,
            },
        )
    ]
    result = assess_aspiration_realism(
        profile,
        catalog_items=catalog,
        settings=_settings(),
    )
    assert result["requiresRealityCheck"] is True
    assert result["signals"]["catalogTypicalMonthsMin"] == 48
    assert result["typicalTimelineLabel"] == "4-6 years"
    assert result["edgeScenario"] == "unrealistic_timeline"


def test_same_role_emits_no_illegal_edge_scenario() -> None:
    """Regression for the 2026-09-21 production 500.

    The same-role branch used to set ``edge = "same_role_no_forward_progress"``,
    which is not a member of the ``EdgeScenario`` Literal, so the response model
    rejected the whole payload. Assert through ``model_validate`` -- a dict-only
    assertion would not have caught the production failure.
    """
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Data Scientist",
        target_role="Data Scientist",
        years_experience=5,
        target_timeline="2 years",
    )
    result = assess_aspiration_realism(profile, catalog_items=[], settings=_settings())
    assert result["requiresRealityCheck"] is True
    assert result["edgeScenario"] is None
    assert "already in this role" in result["headline"]
    GeneratePathsResponse.model_validate({"paths": [], "realityCheck": result})


def test_same_role_offers_a_real_next_step_not_na() -> None:
    """The same-role branch must name a step, not "N/A".

    ``_is_usable_nearer_step`` rejected "Senior Data Scientist" for a Data
    Scientist because ``_titles_effectively_equal`` is a substring test, so it
    read the step up as "the user's own current role". The branch that exists
    to offer a step up therefore offered nothing, on every profile it fired on.
    """
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Data Scientist",
        target_role="Data Scientist",
        years_experience=5,
        target_timeline="2 years",
    )
    result = assess_aspiration_realism(profile, catalog_items=[], settings=_settings())
    assert result["realisticNearestStep"] != "N/A"
    assert result["realisticNearestStep"].lower().startswith("senior")
    assert len(result["suggestedNearTermTargets"]) == 1
    # The client renders a fixed subtitle and never reads `headline`, so this
    # caption is the only place the same-role verdict reaches the user.
    assert "already a Data Scientist" in result["realisticNearestStepCaption"]
    GeneratePathsResponse.model_validate({"paths": [], "realityCheck": result})


def test_same_role_next_step_works_for_a_title_outside_the_taxonomy() -> None:
    """An unresolved same-role title is not "a different, unmodelled field".

    "Marketing Manager" resolves to no taxonomy track, which used to route the
    profile into the unresolved-target branch and answer "no grounded stepping
    stone identified yet for this field" — about the field it is already in.
    """
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Marketing Manager",
        target_role="Marketing Manager",
        years_experience=7,
        target_timeline="2 years",
    )
    result = assess_aspiration_realism(profile, catalog_items=[], settings=_settings())
    assert result["realisticNearestStep"] != "N/A"
    assert "already a Marketing Manager" in result["realisticNearestStepCaption"]


def test_nearer_step_still_rejects_the_users_own_current_role() -> None:
    """The bug ``_is_usable_nearer_step`` was written for must stay fixed.

    Equal seniority on both sides is still not a step, so the confirmed-live
    "data scientist -> ai engineer suggested Data Scientist" case keeps failing.
    """
    assert (
        _is_usable_nearer_step("Senior Data Scientist", "Data Scientist", "Data Scientist")
        is True
    )
    assert (
        _is_usable_nearer_step("Data Scientist", "AI Engineer", "Data Scientist") is False
    )
    assert _is_usable_nearer_step("N/A", "AI Engineer", "Data Scientist") is False
