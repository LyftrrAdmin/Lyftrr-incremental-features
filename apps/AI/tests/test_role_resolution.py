"""Tests for skill-based role resolution (S1)."""

from __future__ import annotations

import pytest

from app.services.skills.loader import load_skills_from_json
from app.services.taxonomy.loader import load_taxonomy_from_json
from app.services.taxonomy.role_level_skills_loader import load_role_level_skills_from_json
from app.services.skills.loader import resolve_profile_skill_keys
from app.services.taxonomy.role_resolution import (
    _rank_levels_by_skills,
    resolve_profile_roles,
    resolve_role_with_skills,
)


@pytest.fixture(autouse=True)
def _load_catalogs() -> None:
    load_taxonomy_from_json()
    load_skills_from_json()
    load_role_level_skills_from_json()


def test_alias_only_resolution_unchanged() -> None:
    roles = resolve_profile_roles("SDE-1", "Staff Engineer")
    assert roles.start is not None
    assert roles.start.level_id == "product_ic_eng.sde_1"
    assert roles.target is not None
    assert roles.target.level_id == "product_ic_eng.sde_3"
    assert roles.start_resolution is not None
    assert roles.start_resolution.method == "alias_exact"


def test_senior_engineer_resolves_via_skills_to_staff() -> None:
    """Ambiguous title with no alias — staff-level skills disambiguate."""
    resolved = resolve_role_with_skills(
        "Senior Engineer",
        ["system_design", "stakeholder_mgmt", "mentoring", "api_design"],
        years_experience=6,
    )
    assert resolved is not None
    assert resolved.level.level_id == "product_ic_eng.sde_3"
    assert resolved.method == "skill_overlap"
    assert resolved.confidence in ("high", "medium")


def test_tech_lead_skills_can_promote_to_staff() -> None:
    """Tech Lead aliases to SDE-2; staff skills override when strong enough."""
    resolved = resolve_role_with_skills(
        "Tech Lead (IC)",
        ["system_design", "api_design", "mentoring", "stakeholder_mgmt"],
        years_experience=7,
    )
    assert resolved is not None
    assert resolved.level.level_id == "product_ic_eng.sde_3"
    assert resolved.method == "skill_overlap"


def test_junior_profile_resolves_sde1() -> None:
    resolved = resolve_role_with_skills(
        "Software Developer",
        ["python", "javascript", "problem_solving"],
        years_experience=1,
    )
    assert resolved is not None
    assert resolved.level.level_id == "product_ic_eng.sde_1"


def test_pm_vs_pmo_via_skills() -> None:
    pm = resolve_role_with_skills(
        "Product Owner",
        ["product_management", "analytics_thinking", "stakeholder_mgmt"],
    )
    pmo = resolve_role_with_skills(
        "Technical Program Manager",
        ["project_management", "stakeholder_mgmt", "communication"],
    )
    assert pm is not None
    assert pmo is not None
    assert pm.level.level_id == "product_management.pm"
    assert pmo.level.level_id == "program_management.pmo"


def test_unresolved_without_alias_or_skills() -> None:
    assert resolve_role_with_skills("Chief Banana Officer", []) is None


def test_unknown_exec_title_is_not_guessed_from_engineering_skills() -> None:
    """CFO/CEO are not in the tech taxonomy — do not map them to Systems Engineer."""
    for title in ("CFO", "Chief Financial Officer", "CEO"):
        resolved = resolve_role_with_skills(
            title,
            ["java", "python", "react"],
            years_experience=3,
            industry="Technology",
        )
        assert resolved is None, title


def test_profile_roles_passes_skills_to_both_legs() -> None:
    roles = resolve_profile_roles(
        "Senior Engineer",
        "Staff Engineer",
        skill_keys=["system_design", "mentoring", "stakeholder_mgmt", "api_design"],
        years_experience=6,
    )
    assert roles.start is not None
    assert roles.start.level_id == "product_ic_eng.sde_3"
    assert roles.target is not None
    assert roles.target.level_id == "product_ic_eng.sde_3"


# ---------------------------------------------------------------------------
# Phase 1: normalization, fuzzy tier, and the function prior on the current leg
# ---------------------------------------------------------------------------

ENGINEERING_SKILLS = ["python", "javascript", "problem_solving"]

# The onboarding specialisation dropdown, verbatim enough for this purpose. The
# bug being fixed was that picking the wrong one of these vetoed resolution.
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


def test_bare_sde_resolves_regardless_of_function() -> None:
    """The reported failure: "SDE" + "Product Management" produced null."""
    for function in ONBOARDING_FUNCTIONS:
        resolved = resolve_role_with_skills(
            "SDE",
            ENGINEERING_SKILLS,
            years_experience=3,
            professional_function=function,
            industry="Technology",
            is_current_leg=True,
        )
        assert resolved is not None, function
        assert resolved.level.track_id == "product_ic_eng", function


def test_software_development_engineer_resolves() -> None:
    for function in ONBOARDING_FUNCTIONS:
        resolved = resolve_role_with_skills(
            "Software Development Engineer",
            ENGINEERING_SKILLS,
            years_experience=3,
            professional_function=function,
            is_current_leg=True,
        )
        assert resolved is not None, function
        assert resolved.level.track_id == "product_ic_eng", function


def test_sde_ordinal_follows_years_experience() -> None:
    junior = resolve_role_with_skills(
        "SDE", ENGINEERING_SKILLS, years_experience=0, is_current_leg=True
    )
    senior = resolve_role_with_skills(
        "SDE",
        ["python", "system_design", "communication", "api_design"],
        years_experience=8,
        is_current_leg=True,
    )
    assert junior is not None and senior is not None
    assert junior.level.ordinal <= senior.level.ordinal


def test_unknown_target_stays_unresolved() -> None:
    """Aspirational titles outside the taxonomy must not borrow the user's own level.

    CTO left this list when the exec levels landed: engineering_management now
    runs up to it, so "CTO" is a title the taxonomy models rather than one it
    has no answer for. CEO and CFO stay -- no exec track was invented for them,
    for the reasons in spec section 7.2 -- as does the nonsense control.
    """
    for target in ("CEO", "CFO", "Chief Banana Officer"):
        roles = resolve_profile_roles(
            "SDE",
            target,
            skill_keys=ENGINEERING_SKILLS,
            years_experience=3,
            professional_function="Product Management",
        )
        assert roles.start is not None, target
        assert roles.target is None, target


def test_cto_resolves_to_the_exec_rung_not_to_the_users_own_level() -> None:
    """The other half of the same guarantee, and the point of adding the level:
    a CTO goal must land on the CTO rung, never on the Riser's own."""
    roles = resolve_profile_roles(
        "SDE",
        "CTO",
        skill_keys=ENGINEERING_SKILLS,
        years_experience=3,
        professional_function="Product Management",
    )
    assert roles.target is not None
    assert roles.target.level_id == "engineering_management.cto"
    assert roles.target.seniority_rank == 8
    assert roles.start is not None and roles.target.level_id != roles.start.level_id


def test_target_leg_gate_unchanged() -> None:
    """A title hinting no track stays unresolved on the target leg, however strong the skills.

    The same title on the current leg is allowed to resolve - that asymmetry is
    the entire point of is_current_leg.
    """
    kwargs = dict(
        years_experience=5,
        professional_function="Finance",
        industry="Technology",
    )
    target = resolve_role_with_skills(
        "Chief Financial Officer", ENGINEERING_SKILLS, is_current_leg=False, **kwargs
    )
    assert target is None

    current = resolve_role_with_skills(
        "Chief Financial Officer", ENGINEERING_SKILLS, is_current_leg=True, **kwargs
    )
    assert current is not None
    # Never high confidence: a human still has to see this title.
    assert current.confidence in ("medium", "low")


def test_is_current_leg_defaults_to_the_safe_value() -> None:
    """An un-threaded call site must behave like the target leg, not the current one."""
    untagged = resolve_role_with_skills(
        "Chief Financial Officer",
        ENGINEERING_SKILLS,
        years_experience=5,
        professional_function="Finance",
    )
    assert untagged is None


def test_software_engineer_ii_never_resolves_sde_1() -> None:
    """The level suffix has to survive normalization."""
    resolved = resolve_role_with_skills("Software Engineer II", [], is_current_leg=True)
    assert resolved is not None
    assert resolved.level.level_id == "product_ic_eng.sde_2"


def test_sde_manager_margin_falls_through() -> None:
    """"Software Development Engineer" must never fuzzy-match the manager title."""
    resolved = resolve_role_with_skills(
        "Software Development Engineer",
        ENGINEERING_SKILLS,
        years_experience=4,
        is_current_leg=True,
    )
    assert resolved is not None
    assert resolved.level.track_id != "engineering_management"


def test_ambiguous_base_title_falls_through_to_skills() -> None:
    """A base title claimed by two tracks produces no margin, so skills decide.

    "Sofware Enginer" is a typo of a base that both it_services_ic and
    product_ic_eng declare; the fuzzy tier must refuse rather than flip a coin.
    """
    from app.services.taxonomy.role_resolution import _fuzzy_track_match

    assert _fuzzy_track_match("Sofware Enginer", years_experience=None) is None


def test_fuzzy_alias_recovers_typos_and_plurals() -> None:
    for title, expected in [
        ("Staff Engineerr", "product_ic_eng.sde_3"),
        ("Data Scientists", "analytics_ic.data_scientist"),
        ("Engineering Manger", "engineering_management.em"),
    ]:
        resolved = resolve_role_with_skills(title, [], is_current_leg=True)
        assert resolved is not None, title
        assert resolved.method == "fuzzy_alias", title
        assert resolved.level.level_id == expected, title
        # A fuzzy hit is a guess about spelling; it never claims high confidence.
        assert resolved.confidence != "high", title


def test_fuzzy_refuses_degenerate_subset_matches() -> None:
    """token_set_ratio alone scores a one-word alias base 100 against any title containing it.

    "Site Reliability Engineer" must not land on whichever level happens to own
    the bare word "engineer".
    """
    from app.services.taxonomy.role_resolution import _fuzzy_track_match

    assert _fuzzy_track_match("Site Reliability Engineer", years_experience=None) is None
    assert _fuzzy_track_match("Software Development Engineer In Test", years_experience=None) is None


def test_function_prior_breaks_ties_only() -> None:
    """The prior reorders equals; it never overrules a clear skills winner."""
    tie_skills = frozenset(resolve_profile_skill_keys(("stakeholder_mgmt", "communication")))
    neutral = _rank_levels_by_skills(tie_skills, years_experience=None)
    top_raw = neutral[0][1]
    tied = {level.track_id for level, raw, _ in neutral if raw == top_raw}
    assert len(tied) > 1, "fixture no longer produces a cross-track tie"

    for track in tied:
        biased = _rank_levels_by_skills(
            tie_skills, years_experience=None, function_prior_track_id=track
        )
        assert biased[0][0].track_id == track

    # A clear winner stays the winner whatever the dropdown said.
    eng_skills = frozenset(resolve_profile_skill_keys(tuple(ENGINEERING_SKILLS)))
    biased = _rank_levels_by_skills(
        eng_skills, years_experience=None, function_prior_track_id="product_management"
    )
    assert biased[0][0].track_id == "product_ic_eng"


def test_prior_never_inflates_the_reported_score() -> None:
    """ResolvedLevel.score must stay raw, or weak matches stop reaching the editorial queue."""
    keys = frozenset(resolve_profile_skill_keys(("stakeholder_mgmt", "communication")))
    ranked = _rank_levels_by_skills(
        keys, years_experience=None, function_prior_track_id="product_management"
    )
    for level, raw, ranking in ranked:
        assert ranking >= raw
        if level.track_id == "product_management":
            assert ranking > raw


def test_wrong_dropdown_no_longer_vetoes_the_current_role() -> None:
    """The regression this whole phase exists for, at the level of the mechanism.

    An unaliased title with clearly engineering skills, filed under "Product
    Management": the target leg still refuses (unchanged), the current leg now
    resolves on the strength of the skills.
    """
    kwargs = dict(
        years_experience=2,
        professional_function="Product Management",
        industry="Technology",
    )
    assert (
        resolve_role_with_skills("Delivery Owner", ENGINEERING_SKILLS, is_current_leg=False, **kwargs)
        is None
    )
    current = resolve_role_with_skills(
        "Delivery Owner", ENGINEERING_SKILLS, is_current_leg=True, **kwargs
    )
    assert current is not None
    assert current.level.track_id == "product_ic_eng"
