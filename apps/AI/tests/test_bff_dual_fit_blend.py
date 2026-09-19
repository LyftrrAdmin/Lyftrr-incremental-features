"""RC8 — dual-fit blend and role-level skill leg.

``score_trajectory_dual_fit`` used to return ``min(role_fit, skill_fit)``, which
erased every candidate-specific signal in the role leg (overshoot penalty,
exact-target boost, transition-type boost) whenever the skill leg was lower --
which was most of the time, because the skill leg scored profile-vs-document
skill bags that two documents for the same transition share verbatim.
"""

from __future__ import annotations

import pytest

from app.services import bff_trajectory_catalog as bff
from app.services.bff_trajectory_catalog import (
    ProfileFields,
    blend_dual_fit,
    score_trajectory_dual_fit,
)
from app.services.taxonomy.role_level_skills_loader import (
    UNSTATED_PROFICIENCY_DEFAULT,
    LevelSkillExpectation,
    score_expectation_coverage,
)
from tests.conftest import make_trajectory_item


def _profile(**kw) -> ProfileFields:
    base = dict(
        current_role="Marketing Analyst",
        target_role="Marketing Manager",
        years_experience=3,
        skills=("data_analysis", "excel", "communication"),
        industry="Marketing",
    )
    base.update(kw)
    return ProfileFields(**base)


# --- blend shape ------------------------------------------------------------


def test_blend_keeps_role_fit_when_skill_leg_missing() -> None:
    """No resolved skills is absence of evidence, not evidence of a bad fit."""
    assert blend_dual_fit(93.75, None) == 93.75
    assert blend_dual_fit(0.0, None) == 0.0


def test_blend_no_longer_collapses_candidates_with_equal_skill_fit() -> None:
    """The exact defect: equal skill legs used to make combined identical."""
    lower = blend_dual_fit(93.8, 50.0)
    higher = blend_dual_fit(100.0, 50.0)
    assert min(93.8, 50.0) == min(100.0, 50.0)  # what the old code produced
    assert higher > lower


def test_blend_is_weighted_average_of_the_two_legs() -> None:
    # 85.0, not the old 88.0: ``blend_dual_fit`` is now an alias for the
    # three-leg blend with the fit leg absent, so the identity and readiness
    # weights renormalise to 0.5/0.8 and 0.3/0.8 rather than the old 0.7/0.3.
    # The two-leg and three-leg paths must not be able to weight the same legs
    # differently, which is why there is only one blend left.
    assert blend_dual_fit(100.0, 60.0) == pytest.approx(85.0)
    assert blend_dual_fit(80.0, 80.0) == pytest.approx(80.0)


def test_blend_weights_are_configurable(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = bff.get_settings()
    # Renamed with the third leg: trajectory_dual_fit_{role,skill}_weight ->
    # trajectory_{identity,readiness,fit}_weight.
    monkeypatch.setattr(settings, "trajectory_identity_weight", 1.0, raising=False)
    monkeypatch.setattr(settings, "trajectory_readiness_weight", 1.0, raising=False)
    assert blend_dual_fit(100.0, 60.0) == pytest.approx(80.0)


def test_blend_clamped_to_unit_scale() -> None:
    assert blend_dual_fit(200.0, 200.0) == 100.0
    assert blend_dual_fit(-50.0, -50.0) == 0.0


# --- role-level skill leg ---------------------------------------------------


_MANAGER = (
    LevelSkillExpectation("communication", "core", 2),
    LevelSkillExpectation("stakeholder_mgmt", "core", 2),
    LevelSkillExpectation("data_analysis", "nice_to_have", 2),
)
_HEAD = (
    LevelSkillExpectation("communication", "core", 3),
    LevelSkillExpectation("stakeholder_mgmt", "core", 3),
    LevelSkillExpectation("team_leadership", "core", 3),
)


def _patch_expectations(monkeypatch: pytest.MonkeyPatch, table: dict) -> None:
    monkeypatch.setattr(
        bff,
        "get_level_skill_expectations",
        lambda level_id: table.get(str(level_id), ()),
    )


def test_expectation_coverage_weights_core_above_nice_to_have() -> None:
    # Unstated proficiency now defaults to 1, so both held skills sit UNDER the
    # required 2 and take half credit: communication (core, w=2) -> 1.0,
    # data_analysis (nice, w=1) -> 0.5, stakeholder_mgmt (core, w=2) missing.
    # 1.5/5 = 30.0. Core still outweighs nice-to-have, which is what this asserts.
    assert score_expectation_coverage(
        {"data_analysis", "excel", "communication"}, _MANAGER
    ) == pytest.approx(30.0)


def test_expectation_coverage_half_credit_under_required_proficiency() -> None:
    # Only communication is held, at the unstated default 1 against a required
    # 3 -> half of 2/6. Unchanged by the default move: 2 and 1 are both under 3.
    assert score_expectation_coverage(
        {"data_analysis", "excel", "communication"}, _HEAD
    ) == pytest.approx(100.0 / 6.0)


def test_expectation_coverage_unstated_proficiency_defaults_to_one() -> None:
    """A claimed skill with no assessed proficiency is worth partial credit.

    2 over-credits (everyone satisfies a min_proficiency=2 expectation for
    free); 0 gives no credit for a skill the person says they hold. 1 is the
    honest middle, and it is the SAME default ``skill_readiness`` applies.
    """
    keys = {"communication", "stakeholder_mgmt", "data_analysis"}
    assert UNSTATED_PROFICIENCY_DEFAULT == 1
    explicit = score_expectation_coverage(
        keys, _MANAGER, skill_proficiency={k: UNSTATED_PROFICIENCY_DEFAULT for k in keys}
    )
    implicit = score_expectation_coverage(keys, _MANAGER, skill_proficiency={})
    assert implicit == pytest.approx(explicit)
    # All three held at 1 against min 2 -> half of everything.
    assert implicit == pytest.approx(50.0)


def test_expectation_coverage_none_when_nothing_to_score() -> None:
    assert score_expectation_coverage({"communication"}, ()) is None


def test_expectation_coverage_honours_stated_proficiency() -> None:
    keys = {"communication", "stakeholder_mgmt", "team_leadership"}
    full = score_expectation_coverage(
        keys, _HEAD, skill_proficiency={k: 3 for k in keys}
    )
    partial = score_expectation_coverage(
        keys, _HEAD, skill_proficiency={k: 1 for k in keys}
    )
    assert full == pytest.approx(100.0)
    assert partial == pytest.approx(50.0)


def test_skill_leg_discriminates_between_target_levels(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Same profile, same document bag, different target level -> different leg."""
    _patch_expectations(
        monkeypatch,
        {"marketing_manager": _MANAGER, "head_of_marketing": _HEAD},
    )
    shared_doc = {
        "target_role": {
            "key_skills": [
                {"skill": "Data Analysis", "skill_key": "data_analysis"},
                {"skill": "Stakeholder Management", "skill_key": "stakeholder_mgmt"},
            ]
        }
    }
    profile = _profile()
    manager = score_trajectory_dual_fit(
        profile,
        make_trajectory_item(
            trajectory_id="traj_manager",
            title="Marketing Analyst to Marketing Manager",
            start_title="Marketing Analyst",
            target_title="Marketing Manager",
            target_level_id="marketing_manager",
            document=dict(shared_doc),
        ),
    )
    head = score_trajectory_dual_fit(
        profile,
        make_trajectory_item(
            trajectory_id="traj_head",
            title="Marketing Analyst to Head of Marketing",
            start_title="Marketing Analyst",
            target_title="Head of Marketing",
            target_level_id="head_of_marketing",
            document=dict(shared_doc),
        ),
    )
    assert manager.skill_fit is not None and head.skill_fit is not None
    assert manager.skill_fit > head.skill_fit


def test_skill_leg_reads_target_level_from_document_when_column_empty(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _patch_expectations(monkeypatch, {"marketing_manager": _MANAGER})
    dual = score_trajectory_dual_fit(
        _profile(),
        make_trajectory_item(
            trajectory_id="t",
            title="Marketing Analyst to Marketing Manager",
            start_title="Marketing Analyst",
            target_title="Marketing Manager",
            document={"target_level_id": "marketing_manager"},
        ),
    )
    # 1.5/5 — see test_expectation_coverage_weights_core_above_nice_to_have.
    assert dual.skill_fit == pytest.approx(30.0)


def test_document_bag_fallback_when_target_level_unknown(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Un-backfilled rows must keep their old behaviour, not score 0."""
    _patch_expectations(monkeypatch, {})
    dual = score_trajectory_dual_fit(
        _profile(),
        make_trajectory_item(
            trajectory_id="t",
            title="Marketing Analyst to Marketing Manager",
            start_title="Marketing Analyst",
            target_title="Marketing Manager",
            document={
                "target_role": {
                    "key_skills": [
                        {"skill": "Data Analysis", "skill_key": "data_analysis"},
                        {"skill": "Excel", "skill_key": "excel"},
                        {"skill": "Communication", "skill_key": "communication"},
                    ]
                }
            },
        ),
    )
    # All three profile keys appear in the document bag, so the raw overlap
    # metric is 100 -- but it is clamped, because it is not commensurable with
    # expectation coverage (see test_document_fallback_cannot_outrank_*).
    assert dual.skill_fit == pytest.approx(bff.DOCUMENT_SKILL_FIT_CAP)
    assert dual.skill_fit_source == "document"


def test_dual_fit_without_profile_skills_leaves_combined_at_role_fit() -> None:
    dual = score_trajectory_dual_fit(
        ProfileFields(current_role="Marketing Analyst", target_role="Marketing Manager"),
        make_trajectory_item(
            trajectory_id="t",
            title="Marketing Analyst to Marketing Manager",
            start_title="Marketing Analyst",
            target_title="Marketing Manager",
            target_level_id="marketing_manager",
        ),
    )
    assert dual.skill_fit is None
    assert dual.combined_fit == dual.role_fit


# --- regression guard for the reported bug ----------------------------------


def test_overshoot_penalty_on_role_leg_now_changes_ordering(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The production bug: an overshooting candidate outranking the exact ask.

    ``role_fit`` already separated the two (the overshoot penalty landed); the
    min() blend threw that away because the skill leg was the lower of the two
    for both candidates. With a weighted blend the penalty survives into the
    sort key.
    """
    penalised = make_trajectory_item(
        trajectory_id="traj_overshoot",
        title="Marketing Analyst to Head of Marketing",
        start_title="Marketing Analyst",
        target_title="Head of Marketing",
        rank=99.0,  # retrieval tiebreak favours the wrong card
    )
    exact = make_trajectory_item(
        trajectory_id="traj_exact",
        title="Marketing Analyst to Marketing Manager",
        start_title="Marketing Analyst",
        target_title="Marketing Manager",
        rank=1.0,
    )
    role_fits = {"traj_overshoot": 93.75, "traj_exact": 100.0}
    monkeypatch.setattr(
        bff,
        "score_trajectory_for_profile",
        lambda profile, item, **kw: role_fits[item.trajectory_id],
    )
    # Identical skill legs, as measured on the live fixture before RC8.
    monkeypatch.setattr(
        bff, "_trajectory_skill_fit", lambda p, i, keys, **kw: (50.0, "expectations")
    )

    profile = _profile()
    ranked = sorted(
        [penalised, exact],
        key=lambda it: (
            -score_trajectory_dual_fit(profile, it).combined_fit,
            -(it.rank or 0.0),
            it.title or "",
        ),
    )
    assert [it.trajectory_id for it in ranked] == ["traj_exact", "traj_overshoot"]
    # ...and the overshooting candidate is still offered, just second.
    assert len(ranked) == 2


# --- mixed-regime result sets (partial backfill) -----------------------------
#
# During a partial backfill both skill metrics appear in ONE ranked list. They
# are not on the same scale: expectation coverage asks what fraction of the
# destination's requirements the profile meets (hard to max), while the
# document-bag fallback asks what fraction of the profile's own keys the
# document happens to name -- which an LLM-written trajectory does by
# construction (trivially maxed). Left uncapped the fallback is systematically
# the higher number, so an un-backfilled overshoot beats a backfilled exact
# match. This is the live seeded-DB shape: 9 trajectories, 8 with a level.

# Document that names every one of the profile's skills back at it -- the
# normal output of the generator, and the reason the bag metric sits near 100.
_SELF_MIRRORING_DOC = {
    "target_role": {
        "key_skills": [
            {"skill": "Data Analysis", "skill_key": "data_analysis"},
            {"skill": "Excel", "skill_key": "excel"},
            {"skill": "Communication", "skill_key": "communication"},
        ]
    }
}


def _mixed_regime_pair(monkeypatch: pytest.MonkeyPatch):
    """The exact live pair: backfilled correct ask vs un-backfilled overshoot."""
    _patch_expectations(monkeypatch, {"marketing_manager": _MANAGER})
    backfilled = make_trajectory_item(
        trajectory_id="traj_manager",
        title="Marketing Analyst to Marketing Manager",
        start_title="Marketing Analyst",
        target_title="Marketing Manager",
        target_level_id="marketing_manager",
        document=dict(_SELF_MIRRORING_DOC),
        rank=1.0,
    )
    un_backfilled = make_trajectory_item(
        trajectory_id="traj_head",
        title="Marketing Analyst to Head of Marketing",
        start_title="Marketing Analyst",
        target_title="Head of Marketing",
        document=dict(_SELF_MIRRORING_DOC),  # no target_level_id -> fallback
        rank=99.0,
    )
    return backfilled, un_backfilled


def test_document_fallback_cannot_outrank_a_level_matched_better_candidate(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The regression: a worse destination must not win by scoring regime.

    ``Analyst -> Head`` is a worse destination and loses on the role leg,
    92.75 vs 100.0. Note what that 7.25 actually is: no taxonomy is loaded in
    this test, so ``target_level`` is None, ``overshoot_penalty`` returns 0.00,
    and the whole gap is fuzzy title distance (WRatio scores "Marketing
    Manager" against "Head of Marketing" at 85.5, halved into the base). The
    level penalty is NOT what separates them here.

    That makes this a deliberately conservative version of the live case: with
    the level resolved the penalty does land and the role-leg gap widens to
    14.25 (100.00 vs 85.75). A fix that holds at 7.25 holds at 14.25 too.

    Before the cap, the fallback skill leg of 100.0 beat the exact match's
    honest coverage of 60.0 by enough (0.3 x 40 = 12 points of combined) to
    overwhelm the 0.7 x 7.25 = 5.1 points the role leg had separated them by --
    94.93 vs 88.00, the wrong card first.
    """
    backfilled, un_backfilled = _mixed_regime_pair(monkeypatch)
    profile = _profile()

    exact = score_trajectory_dual_fit(profile, backfilled)
    overshoot = score_trajectory_dual_fit(profile, un_backfilled)

    # The role leg correctly prefers the exact ask...
    assert exact.role_fit > overshoot.role_fit
    # ...and the blend must not undo that. (Asserted first: this is the defect.)
    assert exact.combined_fit > overshoot.combined_fit
    # The two regimes are genuinely both in play -- this is a mixed result set.
    assert exact.skill_fit_source == "expectations"
    assert overshoot.skill_fit_source == "document"

    ranked = sorted(
        [un_backfilled, backfilled],
        key=lambda it: (
            -score_trajectory_dual_fit(profile, it).combined_fit,
            -(it.rank or 0.0),
            it.title or "",
        ),
    )
    assert [it.trajectory_id for it in ranked] == ["traj_manager", "traj_head"]


def test_document_fallback_is_capped_below_a_strong_coverage_score(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The cap is what makes the two regimes comparable at all."""
    _, un_backfilled = _mixed_regime_pair(monkeypatch)
    dual = score_trajectory_dual_fit(_profile(), un_backfilled)
    assert dual.skill_fit == pytest.approx(bff.DOCUMENT_SKILL_FIT_CAP)
    # It is still a real signal downward: a document naming none of the
    # profile's skills still scores 0, so near-ties can still be broken.
    barren = make_trajectory_item(
        trajectory_id="traj_barren",
        title="Marketing Analyst to Head of Marketing",
        start_title="Marketing Analyst",
        target_title="Head of Marketing",
        document={"target_role": {"key_skills": [{"skill": "Welding", "skill_key": "welding"}]}},
    )
    assert score_trajectory_dual_fit(_profile(), barren).skill_fit == pytest.approx(0.0)


def test_skill_fit_source_labels_each_regime(monkeypatch: pytest.MonkeyPatch) -> None:
    """All three cases, so a mixed result set is diagnosable from the logs."""
    backfilled, un_backfilled = _mixed_regime_pair(monkeypatch)
    profile = _profile()

    assert score_trajectory_dual_fit(profile, backfilled).skill_fit_source == "expectations"
    assert score_trajectory_dual_fit(profile, un_backfilled).skill_fit_source == "document"

    no_skills = ProfileFields(
        current_role="Marketing Analyst", target_role="Marketing Manager"
    )
    none_case = score_trajectory_dual_fit(profile=no_skills, item=backfilled)
    assert none_case.skill_fit is None
    assert none_case.skill_fit_source is None


# --- unassessed proficiency inferred from the resolved current level --------
#
# The comparison in ``score_expectation_coverage`` is ``actual`` (PERSON) vs
# ``required`` (ROLE). ``required`` is real data and is never defaulted; only
# ``actual`` was invented, as a flat constant, for a skill the profile CLAIMS
# but carries no assessed BARS value for. Once the Riser's current level is
# resolved, that level's own expectations are better evidence than a constant.


_ANALYST = (
    LevelSkillExpectation("data_analysis", "core", 2),
    LevelSkillExpectation("excel", "core", 2),
    LevelSkillExpectation("communication", "nice_to_have", 1),
)


class _FakeLevel:
    def __init__(self, level_id: str) -> None:
        self.level_id = level_id


def test_unassessed_proficiency_inferred_from_current_level() -> None:
    """A claimed skill the CURRENT role requires at 2 reads as 2, not as 1.

    Against ``_MANAGER`` (total weight 5): communication is claimed and the
    analyst level only wants it at 1, so it stays under the manager's required
    2 and takes half of w=2; stakeholder_mgmt is unclaimed and earns nothing;
    data_analysis is claimed and the analyst level requires it at 2, so it now
    MEETS the manager's 2 and takes the full w=1 instead of half. 2.0/5 = 40.0
    against the flat default's 1.5/5 = 30.0.
    """
    keys = {"data_analysis", "excel", "communication"}
    flat = score_expectation_coverage(keys, _MANAGER)
    inferred = score_expectation_coverage(
        keys, _MANAGER, current_level_expectations=_ANALYST
    )
    assert flat == pytest.approx(30.0)
    assert inferred == pytest.approx(40.0)


def test_inference_does_not_lift_a_level_that_wants_everything_higher() -> None:
    """Head of Marketing wants 3 everywhere; inferred 1-2 is still under it.

    This is the half of the effect that matters: the exact match rises and the
    one-rung overshoot does not, so the spread widens rather than everything
    inflating together.
    """
    keys = {"data_analysis", "excel", "communication"}
    assert score_expectation_coverage(
        keys, _HEAD, current_level_expectations=_ANALYST
    ) == pytest.approx(score_expectation_coverage(keys, _HEAD))


def test_assessed_proficiency_still_wins_over_the_inference() -> None:
    """A real measurement is never overridden by an inference, in either direction."""
    keys = {"data_analysis", "excel", "communication"}
    assert score_expectation_coverage(
        keys,
        _MANAGER,
        skill_proficiency={"data_analysis": 0},
        current_level_expectations=_ANALYST,
    ) == pytest.approx(score_expectation_coverage(keys, _MANAGER, skill_proficiency={"data_analysis": 0}))
    assert score_expectation_coverage(
        keys,
        _MANAGER,
        skill_proficiency={"communication": 3},
        current_level_expectations=_ANALYST,
    ) == pytest.approx(60.0)


def test_skill_outside_the_current_level_keeps_the_floor_not_exclusion() -> None:
    """A skill the current role does not list must NOT be dropped.

    A skill the Riser holds that their current role does not require is often
    the most load-bearing signal in a pivot -- a data analyst moving into
    finance who has already done cashflow analysis. Excluding it would erase
    exactly the evidence that makes the pivot plausible, so it falls back to
    the flat floor and keeps its half credit.
    """
    keys = {"cashflow_analysis"}
    target = (LevelSkillExpectation("cashflow_analysis", "core", 2),)
    # ``_ANALYST`` says nothing about cashflow_analysis.
    assert score_expectation_coverage(
        keys, target, current_level_expectations=_ANALYST
    ) == pytest.approx(50.0)


def test_inference_is_floored_at_the_flat_default() -> None:
    """A current level that requires 0 must not score BELOW the flat floor."""
    keys = {"communication"}
    target = (LevelSkillExpectation("communication", "core", 1),)
    zero_level = (LevelSkillExpectation("communication", "core", 0),)
    assert score_expectation_coverage(
        keys, target, current_level_expectations=zero_level
    ) == pytest.approx(100.0)


def test_no_current_level_keeps_the_flat_default() -> None:
    """Current level unresolved -> flat floor for every unassessed skill."""
    keys = {"data_analysis", "excel", "communication"}
    assert score_expectation_coverage(
        keys, _MANAGER, current_level_expectations=None
    ) == pytest.approx(30.0)
    assert score_expectation_coverage(
        keys, _MANAGER, current_level_expectations=()
    ) == pytest.approx(30.0)
    assert UNSTATED_PROFICIENCY_DEFAULT == 1


def test_readiness_leg_uses_the_resolved_start_level(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """End of the wire: ``start_level`` reaches the scorer through dual fit."""
    _patch_expectations(
        monkeypatch,
        {"marketing_analyst": _ANALYST, "marketing_manager": _MANAGER},
    )
    item = make_trajectory_item(
        trajectory_id="t",
        title="Marketing Analyst to Marketing Manager",
        start_title="Marketing Analyst",
        target_title="Marketing Manager",
        target_level_id="marketing_manager",
    )
    without = score_trajectory_dual_fit(_profile(), item)
    with_start = score_trajectory_dual_fit(
        _profile(), item, start_level=_FakeLevel("marketing_analyst")
    )
    assert without.skill_fit == pytest.approx(30.0)
    assert with_start.skill_fit == pytest.approx(40.0)
    assert with_start.skill_fit_source == "expectations"


def test_role_resolution_keeps_the_flat_floor(monkeypatch: pytest.MonkeyPatch) -> None:
    """§6.3: resolution must NOT infer from the level it is resolving.

    Resolution is what PRODUCES the current level, so scoring a candidate level
    using that level's own expectations as the profile's proficiency would be
    circular -- every level would score itself. The two call sites differ on
    purpose; this test is what stops someone "unifying" them.
    """
    from app.services.taxonomy import role_resolution

    # Behavioural, not textual: the level being scored here IS ``_ANALYST``. If
    # resolution inferred the profile's unassessed proficiency from the level
    # under test, every expectation would be met by construction and this would
    # read 100.0 -- the level would score itself.
    scored = role_resolution._score_level_skills(
        frozenset({"data_analysis", "excel", "communication"}),
        _ANALYST,
        level=None,  # type: ignore[arg-type]
        years_experience=None,
    )
    # data_analysis 1<2 half (1.0), excel 1<2 half (1.0), communication 1>=1
    # full (1.0) -> 3.0/5 = 60.0. Inference would have made this 100.0.
    assert scored == pytest.approx(60.0)
