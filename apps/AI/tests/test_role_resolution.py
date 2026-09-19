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
    """The prior reorders equals; it never overrules a clear skills winner.

    The fixture used to tie on ("stakeholder_mgmt", "communication"). Those are
    the two most widely held skills in the taxonomy (13/21 and 9/21 levels), and
    a skill that broad can no longer put a level into the ranking at all -- see
    ``_is_discriminating_skill``. That is the point of the gate, so the fixture
    moves to skills that are discriminating AND still tie, rather than the gate
    being relaxed. This pair ties across three tracks, so it exercises the prior
    harder than the original two.
    """
    tie_skills = frozenset(resolve_profile_skill_keys(("analytics_thinking", "project_management")))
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


# --- Skill discrimination gate -------------------------------------------
# A skill may only serve as evidence of WHICH level someone is at if it
# actually narrows the field. score_expectation_coverage is correct on its own
# -- it skips expectations the profile does not hold -- but _score_level_skills
# adds _yoe_bonus on top regardless of overlap, so every level scored > 0 for
# every profile and years of experience alone ranked them. Measured: a single
# junk skill ranked 10 levels, byte-identical to a purely clinical profile.


def test_a_profile_with_no_recognised_skills_ranks_nothing() -> None:
    """"No evidence" must not be indistinguishable from "weak evidence"."""
    assert _rank_levels_by_skills(frozenset({"zzzz_not_a_real_skill"}), years_experience=4) == []


def test_skills_outside_the_taxonomy_vocabulary_rank_nothing() -> None:
    """A clinical profile has real skills; the taxonomy just cannot read them.

    Ranking nothing is the correct outcome -- the caller then falls back to
    title resolution or leaves the leg unresolved, and unresolved is a state
    the pipeline handles. A confident wrong level is not.
    """
    clinical = frozenset(resolve_profile_skill_keys(("patient_care", "triage", "phlebotomy")))
    assert _rank_levels_by_skills(clinical, years_experience=4) == []


def test_generic_skills_alone_cannot_resolve_a_level() -> None:
    """The regression that put a Registered Nurse on an engineering level.

    ``communication`` is held by 9 of 21 levels and ``stakeholder_mgmt`` by 13.
    Both are declared "core", so importance is no guide -- only breadth is.
    """
    generic = frozenset(resolve_profile_skill_keys(("communication", "stakeholder_mgmt")))
    assert _rank_levels_by_skills(generic, years_experience=4) == []


def test_a_discriminating_skill_still_resolves() -> None:
    """The gate must not simply switch skills-based resolution off."""
    ranked = _rank_levels_by_skills(
        frozenset(resolve_profile_skill_keys(("python", "system_design"))),
        years_experience=5,
    )
    assert ranked, "a narrow, informative skill set must still rank levels"
    assert all(raw > 0 for _lvl, raw, _rank in ranked)


def test_nurse_and_esg_titles_resolve_to_nothing_rather_than_to_engineering() -> None:
    """Both acquired ``engineering_management.em`` in the live catalogue."""
    for title, skills in (
        ("Registered Nurse", ("patient_care", "communication", "time_management")),
        ("ESG Programme Manager", ("sustainability_reporting", "stakeholder_mgmt")),
    ):
        resolved = resolve_role_with_skills(title, skills, years_experience=5, is_current_leg=True)
        level_id = getattr(getattr(resolved, "level", None), "level_id", None)
        assert level_id != "engineering_management.em", title


def test_a_genuine_engineering_manager_still_resolves() -> None:
    """The counterpart the gate must not break."""
    resolved = resolve_role_with_skills(
        "Engineering Manager",
        ("team_leadership", "system_design", "stakeholder_mgmt"),
        years_experience=9,
        is_current_leg=True,
    )
    assert resolved is not None
    assert resolved.level.level_id == "engineering_management.em"


def test_the_gate_stands_down_on_a_pool_too_small_to_support_a_share() -> None:
    """With one level loaded every skill has share 1.0 and nothing would pass.

    The gate is a statistical claim about the vocabulary, so below a usable
    sample it must stand down rather than reject everything -- otherwise a
    sparse taxonomy or a partially-loaded cache silently resolves nothing.
    """
    from app.services.taxonomy import role_resolution as rr

    assert rr._MIN_POOL_FOR_DISCRIMINATION > 1
    pool = rr._curated_levels_with_skills()
    if len(pool) < rr._MIN_POOL_FOR_DISCRIMINATION:
        pytest.skip("fixture pool is already below the floor")
    # Above the floor, a near-universal skill is correctly rejected...
    assert not rr._is_discriminating_skill("stakeholder_mgmt")


def test_synthetic_levels_do_not_move_the_discrimination_denominator() -> None:
    """Shares are measured over the pool the ranking draws from.

    Counting synthetic levels would make a skill's share depend on how many
    unrelated roles happened to be synthesized, so synthesizing one role could
    silently change another role's resolution. test_role_synthesis_isolation's
    frozen cases catch that; this asserts the mechanism directly.
    """
    from app.services.taxonomy import role_resolution as rr
    from app.services.taxonomy.loader import get_level_by_id

    pool = rr._curated_levels_with_skills()
    assert pool, "fixture must load some curated levels"
    assert all(not getattr(get_level_by_id(lid), "is_synthetic", False) for lid in pool)


# --- Adjudication gate ---------------------------------------------------
# The LLM must be reached only when the deterministic tiers genuinely cannot
# separate the candidates. Measured on the seeded taxonomy: Group Product
# Manager picks director over pm by 1.76 points with vp_product 3.00 behind,
# while Product Manager wins by 66.14.


def _ranked_for(skills, yoe):
    from app.services.taxonomy.role_resolution import _rank_levels_by_skills

    return _rank_levels_by_skills(
        frozenset(resolve_profile_skill_keys(skills)), years_experience=yoe
    )


def test_a_confident_resolution_does_not_escalate() -> None:
    """Escalating a 66-point win would be pure cost."""
    from app.services.taxonomy.role_resolution import adjudication_request_for

    skills = ("product_management", "stakeholder_mgmt", "analytics_thinking")
    resolved = resolve_role_with_skills("Product Manager", skills, years_experience=6)
    req = adjudication_request_for("Product Manager", _ranked_for(skills, 6), resolved=resolved)
    assert req is None


def test_a_near_tie_escalates() -> None:
    from app.services.taxonomy.role_resolution import adjudication_request_for

    skills = ("product_management", "team_leadership", "strategic_thinking")
    resolved = resolve_role_with_skills("Group Product Manager", skills, years_experience=10)
    req = adjudication_request_for("Group Product Manager", _ranked_for(skills, 10), resolved=resolved)
    assert req is not None
    # The precedence order (cross_track, then near_tie, then fuzzy_medium) is a
    # tested property: this fixture's top two sit in the same track and the
    # resolution method isn't a medium-confidence fuzzy alias, so only
    # near_tie can fire. An "in (...)" over the whole reason enum would pass
    # no matter which branch actually ran.
    assert req.reason == "near_tie"
    ids = [c.level_id for c in req.candidates]
    assert "product_management.director" in ids
    assert "product_management.pm" in ids


def test_a_distant_cross_track_runner_up_does_not_escalate() -> None:
    """Different track is not by itself ambiguity.

    Product Manager beats analytics_ic.analyst by 66 points. The runner-up
    being in another track says nothing when the gap is that wide, and
    escalating it would put an LLM call on a confidently-resolved title --
    criterion A2.
    """
    from app.services.taxonomy.role_resolution import adjudication_request_for

    skills = ("product_management", "stakeholder_mgmt", "analytics_thinking")
    ranked = _ranked_for(skills, 6)
    assert len(ranked) >= 2
    assert ranked[0][0].track_id != ranked[1][0].track_id, "fixture no longer cross-track"
    assert (ranked[0][1] - ranked[1][1]) > 10.0, "fixture no longer a wide gap"
    resolved = resolve_role_with_skills("Product Manager", skills, years_experience=6)
    assert adjudication_request_for("Product Manager", ranked, resolved=resolved) is None


def test_the_shortlist_is_bounded_and_ordered_best_first() -> None:
    from app.config import get_settings
    from app.services.taxonomy.role_resolution import adjudication_request_for

    skills = ("product_management", "team_leadership", "strategic_thinking")
    resolved = resolve_role_with_skills("Group Product Manager", skills, years_experience=10)
    req = adjudication_request_for("Group Product Manager", _ranked_for(skills, 10), resolved=resolved)
    assert req is not None
    assert 2 <= len(req.candidates) <= get_settings().role_resolution_adjudicate_max_candidates
    scores = [c.score for c in req.candidates]
    assert scores == sorted(scores, reverse=True)


def test_an_empty_ranking_does_not_escalate() -> None:
    """Nothing to adjudicate between. Generation handles unresolved."""
    from app.services.taxonomy.role_resolution import adjudication_request_for

    assert adjudication_request_for("Registered Nurse", [], resolved=None) is None


def test_a_single_candidate_does_not_escalate() -> None:
    """One candidate is not a tie, however low its score."""
    from app.services.taxonomy.role_resolution import adjudication_request_for

    ranked = _ranked_for(("python", "system_design"), 5)[:1]
    assert adjudication_request_for("Engineer", ranked, resolved=None) is None


def test_disabling_the_flag_stops_all_escalation() -> None:
    from app.config import get_settings
    from app.services.taxonomy.role_resolution import adjudication_request_for

    get_settings.cache_clear()
    import os

    os.environ["ROLE_RESOLUTION_ADJUDICATE_ENABLED"] = "false"
    get_settings.cache_clear()
    try:
        skills = ("product_management", "team_leadership", "strategic_thinking")
        resolved = resolve_role_with_skills("Group Product Manager", skills, years_experience=10)
        assert adjudication_request_for(
            "Group Product Manager", _ranked_for(skills, 10), resolved=resolved
        ) is None
    finally:
        os.environ.pop("ROLE_RESOLUTION_ADJUDICATE_ENABLED", None)
        get_settings.cache_clear()


def test_deterministic_answer_is_always_in_the_shortlist() -> None:
    """Reproduces the shipped bug: the shortlist can omit the deterministic answer.

    ``resolve_role_with_skills`` ranks confined to the alias's own track
    (``rank_track = alias_level.track_id``), but a caller may pass an
    unconfined ranking -- exactly what an unhinted skills ranking looks like.
    "Enginering Manager" (a typo) resolves via the fuzzy tier to
    ``engineering_management.em``, but an unconfined skills ranking on a
    plain engineering profile puts four IC engineering levels ahead of it and
    drops it off the shortlist entirely. Adjudicating that shortlist would be
    guaranteed to relocate an engineering-management title onto an IC
    engineer -- the exact failure class ``test_role_synthesis_isolation.py``
    exists to catch.
    """
    from app.services.taxonomy.role_resolution import adjudication_request_for

    skills = ENGINEERING_SKILLS
    resolved = resolve_role_with_skills(
        "Enginering Manager", skills, years_experience=9, is_current_leg=True
    )
    assert resolved is not None
    assert resolved.level.level_id == "engineering_management.em"
    assert resolved.method == "fuzzy_alias"

    keys = frozenset(resolve_profile_skill_keys(tuple(skills)))
    unconfined = _rank_levels_by_skills(keys, years_experience=9)
    # Confirms this reproduces the bug: the deterministic level is not even in
    # the unconfined ranking, let alone its top candidates.
    assert all(lvl.level_id != resolved.level.level_id for lvl, _raw, _rank in unconfined)

    req = adjudication_request_for("Enginering Manager", unconfined, resolved=resolved)
    assert req is not None
    ids = [c.level_id for c in req.candidates]
    assert resolved.level.level_id in ids


def test_cross_track_margin_window_is_pinned() -> None:
    """Pins the 5-10 point window ``role_resolution_adjudicate_cross_track_margin`` opens.

    Re-running the frozen 128-case set with the setting forced to 0 produces
    an identical escalation count -- every real cross-track escalation also
    falls inside the narrow near-tie margin, so nothing in the fixture data
    exercises this window. Pin it directly with a synthetic ranking instead
    of hunting for a real case.
    """
    from app.config import get_settings
    from app.services.taxonomy.role_resolution import adjudication_request_for
    from app.services.taxonomy.types import LevelRecord, TrackRecord

    track_a = TrackRecord(track_id="synthetic_track_a", display_name="Synthetic Track A")
    track_b = TrackRecord(track_id="synthetic_track_b", display_name="Synthetic Track B")
    top = LevelRecord(
        level_id="synthetic_track_a.l1",
        track_id="synthetic_track_a",
        ordinal=1,
        canonical_title="Synthetic Track A Level 1",
        track=track_a,
        seniority_rank=3,
    )
    runner_up = LevelRecord(
        level_id="synthetic_track_b.l1",
        track_id="synthetic_track_b",
        ordinal=1,
        canonical_title="Synthetic Track B Level 1",
        track=track_b,
        seniority_rank=3,
    )
    # Gap of 7.0: strictly between the near-tie margin (5.0) and the
    # cross-track margin (10.0) at their defaults, so only cross_track can
    # fire -- if the margin were inert, this would escalate regardless of
    # where it is set, which is exactly what the second half checks.
    ranked = [(top, 80.0, 80.0), (runner_up, 73.0, 73.0)]

    req = adjudication_request_for("Synthetic Title", ranked, resolved=None)
    assert req is not None
    assert req.reason == "cross_track"

    import os

    os.environ["ROLE_RESOLUTION_ADJUDICATE_CROSS_TRACK_MARGIN"] = "5"
    get_settings.cache_clear()
    try:
        assert adjudication_request_for("Synthetic Title", ranked, resolved=None) is None
    finally:
        os.environ.pop("ROLE_RESOLUTION_ADJUDICATE_CROSS_TRACK_MARGIN", None)
        get_settings.cache_clear()
