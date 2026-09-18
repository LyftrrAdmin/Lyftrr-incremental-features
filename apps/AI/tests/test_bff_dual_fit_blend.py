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
    assert blend_dual_fit(100.0, 60.0) == pytest.approx(88.0)
    assert blend_dual_fit(80.0, 80.0) == pytest.approx(80.0)


def test_blend_weights_are_configurable(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = bff.get_settings()
    monkeypatch.setattr(settings, "trajectory_dual_fit_role_weight", 1.0, raising=False)
    monkeypatch.setattr(settings, "trajectory_dual_fit_skill_weight", 1.0, raising=False)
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
    # communication (core, w=2) matched, data_analysis (nice, w=1) matched,
    # stakeholder_mgmt (core, w=2) missing -> 3/5.
    assert score_expectation_coverage(
        {"data_analysis", "excel", "communication"}, _MANAGER
    ) == pytest.approx(60.0)


def test_expectation_coverage_half_credit_under_required_proficiency() -> None:
    # Only communication is held, at BARS 2 against a required 3 -> half of 2/6.
    assert score_expectation_coverage(
        {"data_analysis", "excel", "communication"}, _HEAD
    ) == pytest.approx(100.0 / 6.0)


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
    assert dual.skill_fit == pytest.approx(60.0)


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
    # All three profile keys appear in the document bag -> the old overlap metric.
    assert dual.skill_fit == pytest.approx(100.0)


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
    monkeypatch.setattr(bff, "_trajectory_skill_fit", lambda p, i, keys: 50.0)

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
