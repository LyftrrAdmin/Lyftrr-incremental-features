"""When the reality check fires, the nearer goal becomes the effective target.

The defect, live, for ``Junior Software Engineer -> Chief Technology Officer in
2 years``::

    Reality check: requiresRealityCheck=true, score 28, "10-15 years",
                   realisticNearestStep = "Engineering Manager"

     81%  Junior Software Engineer to Chief Technology Officer  [BEST MATCH]
      0%  Junior Software Engineer to Engineering Manager

The one role the system has just recommended is the lowest-scoring card on the
page, beside a best match for the goal the same payload calls unrealistic. The
identity constants (see test_bff_three_leg_score.py) explain the 0; this module
pins the product decision that explains the ordering: once the reality check has
named a usable nearer step, THAT is the role the cards are matched against. The
stated ask is retained as long-term context, not as the matching target.

See docs/trajectory-match-score-spec.md Sec 7.3.
"""

from __future__ import annotations

from typing import Any, Dict, List
from unittest.mock import patch

import pytest

from app.services import bff_trajectory_catalog as bff
from app.services.bff_trajectory_catalog import (
    MATCH_TIER_EXACT,
    ProfileFields,
    retarget_cards_to_nearer_goal,
)
from app.services.taxonomy.types import LevelRecord, ResolvedRoles, TrackRecord
from tests.conftest import make_trajectory_item

_ENG = TrackRecord(track_id="engineering", display_name="Engineering", function="Engineering")


def _level(level_id: str, rank: int, title: str) -> LevelRecord:
    return LevelRecord(
        level_id=level_id,
        track_id=_ENG.track_id,
        ordinal=rank,
        canonical_title=title,
        track=_ENG,
        seniority_rank=rank,
    )


SDE1 = _level("eng.sde1", 1, "Junior Software Engineer")
EM = _level("eng.em", 4, "Engineering Manager")
CTO = _level("eng.cto", 8, "Chief Technology Officer")
_BY_ID = {lv.level_id: lv for lv in (SDE1, EM, CTO)}
_BY_TITLE = {lv.canonical_title.lower(): lv for lv in (SDE1, EM, CTO)}


def _profile() -> ProfileFields:
    return ProfileFields(
        current_role="Junior Software Engineer",
        target_role="Chief Technology Officer",
        years_experience=1,
        skills=("python", "javascript"),
        industry="Technology",
        target_timeline="2 years",
    )


def _item(tid: str, target: LevelRecord):
    return make_trajectory_item(
        trajectory_id=tid,
        title=f"Junior Software Engineer to {target.canonical_title}",
        start_title="Junior Software Engineer",
        target_title=target.canonical_title,
        start_level_id=SDE1.level_id,
        target_level_id=target.level_id,
    )


def _card(tid: str, name: str, pct: int, *, best: bool) -> Dict[str, Any]:
    return {
        "pathName": name,
        "matchScorePct": pct,
        "isBestMatch": best,
        "catalogTrajectoryId": tid,
        "identityPct": None,
        "readinessPct": None,
        "fitPct": None,
        "matchTier": "unresolved",
        "readinessSource": None,
    }


def _reality_check(nearest: str = "Engineering Manager", requires: bool = True):
    return {
        "requiresRealityCheck": requires,
        "aspirationRealismScore": 28,
        "realisticNearestStep": nearest,
        "edgeScenario": "unrealistic_timeline",
    }


def _run(
    paths: List[Dict[str, Any]],
    items: List[Any],
    reality_check: Dict[str, Any],
    *,
    resolve_titles: bool = True,
):
    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: _BY_ID.get(str(lid)),
    ), patch(
        "app.services.bff_trajectory_catalog.lookup_level",
        side_effect=lambda t: _BY_TITLE.get((t or "").strip().lower())
        if resolve_titles
        else None,
    ), patch(
        "app.services.bff_trajectory_catalog.resolve_roles_for_profile",
        return_value=ResolvedRoles(start=SDE1, target=CTO),
    ):
        return retarget_cards_to_nearer_goal(
            _profile(), paths, items, reality_check
        )


def _s3_inputs():
    items = [_item("t_cto", CTO), _item("t_em", EM)]
    paths = [
        _card("t_cto", "Junior Software Engineer to Chief Technology Officer", 81, best=True),
        _card("t_em", "Junior Software Engineer to Engineering Manager", 25, best=False),
    ]
    return paths, items


# --- the fix -----------------------------------------------------------------


def test_the_recommended_nearer_goal_becomes_the_best_match() -> None:
    """The whole point: the role the reality check recommends is the role the
    cards are matched against, so it wins."""
    paths, items = _s3_inputs()
    out, rc = _run(paths, items, _reality_check())
    assert [c["catalogTrajectoryId"] for c in out] == ["t_em", "t_cto"]
    assert out[0]["isBestMatch"] is True
    assert out[1]["isBestMatch"] is False
    assert out[0]["matchTier"] == MATCH_TIER_EXACT
    assert rc["retargetedToNearerGoal"] is True


def test_the_stated_ask_stays_on_the_page_and_stays_above_zero() -> None:
    """A Riser told to aim for Engineering Manager must still be able to choose
    the CTO path. It is a four-rung overshoot of the effective target, which is
    a low score -- but a role on the Riser's own ladder is never a 0% match (the
    same-track floor, spec Sec 7.2)."""
    paths, items = _s3_inputs()
    out, _ = _run(paths, items, _reality_check())
    cto = next(c for c in out if c["catalogTrajectoryId"] == "t_cto")
    assert cto["matchScorePct"] > 0
    assert min(c["matchScorePct"] for c in out) > 0
    assert out[0]["matchScorePct"] >= cto["matchScorePct"]


def test_the_effective_target_is_stated_in_the_payload_not_left_to_inference() -> None:
    """Re-targeting must be visible. Which role the cards were scored against
    cannot be something a consumer has to reverse-engineer from the numbers."""
    paths, items = _s3_inputs()
    out, rc = _run(paths, items, _reality_check())
    assert rc["effectiveTarget"] == "Engineering Manager"
    assert rc["effectiveTargetLevelId"] == "eng.em"
    assert rc["statedTarget"] == "Chief Technology Officer"
    assert all(c["scoredAgainst"] == "Engineering Manager" for c in out)


# --- when it must NOT fire ---------------------------------------------------


def test_no_reality_check_means_no_retarget() -> None:
    """The regression guard for every ordinary request: a realistic ask is
    matched against the role the Riser actually stated."""
    paths, items = _s3_inputs()
    before = [dict(c) for c in paths]
    out, rc = _run(paths, items, _reality_check(requires=False))
    assert [(c["catalogTrajectoryId"], c["matchScorePct"]) for c in out] == [
        (c["catalogTrajectoryId"], c["matchScorePct"]) for c in before
    ]
    assert rc.get("retargetedToNearerGoal") is False
    assert all(c["scoredAgainst"] == "Chief Technology Officer" for c in out)


@pytest.mark.parametrize("placeholder", ["N/A", "your next role", "", "   "])
def test_a_placeholder_nearer_step_is_never_an_effective_target(placeholder: str) -> None:
    """``_is_usable_nearer_step`` is the gate. Scoring cards against the string
    'N/A' would be worse than not re-targeting at all."""
    paths, items = _s3_inputs()
    out, rc = _run(paths, items, _reality_check(nearest=placeholder))
    assert rc["retargetedToNearerGoal"] is False
    assert [c["catalogTrajectoryId"] for c in out] == ["t_cto", "t_em"]


def test_an_unresolvable_nearer_step_falls_back_to_the_stated_target() -> None:
    """Identity is a level comparison. A nearer goal that resolves to no
    taxonomy level cannot be compared to anything, so there is nothing to score
    against -- the documented degradation is the original scoring, unchanged
    and explicitly marked as not re-targeted."""
    paths, items = _s3_inputs()
    out, rc = _run(paths, items, _reality_check(), resolve_titles=False)
    assert rc["retargetedToNearerGoal"] is False
    assert rc.get("effectiveTarget") is None
    assert [c["catalogTrajectoryId"] for c in out] == ["t_cto", "t_em"]


# --- the measured assumption -------------------------------------------------


def test_a_retarget_with_no_matching_candidate_is_reported_not_hidden() -> None:
    """Re-scoring the already-retrieved set assumes the nearer goal is usually
    on the way to the stated one, so its candidates are already present. That
    assumption is measured rather than trusted: when no candidate resolves to
    the nearer goal, the pass says so, and the rate at which a second retrieval
    would actually be needed becomes observable."""
    items = [_item("t_cto", CTO)]
    paths = [_card("t_cto", "Junior Software Engineer to CTO", 81, best=True)]
    with patch.object(bff, "emit_json") as emit:
        out, rc = _run(paths, items, _reality_check())
    events = [c.args[2] for c in emit.call_args_list]
    assert "bff.paths.retarget_no_candidate" in events
    assert rc["retargetedToNearerGoal"] is True
    assert len(out) == 1


def test_a_retarget_with_a_matching_candidate_reports_nothing() -> None:
    paths, items = _s3_inputs()
    with patch.object(bff, "emit_json") as emit:
        _run(paths, items, _reality_check())
    events = [c.args[2] for c in emit.call_args_list]
    assert "bff.paths.retarget_no_candidate" not in events


# --- FIX 2: the roles=None equivalence, and roles= being load-bearing --------
#
# `_build_path_cards_with_merged`'s docstring documents that
# `retarget_cards_to_nearer_goal` is the ONE call site where a supplied
# `roles` is user-visible (see there). These tests pin that property directly
# against `retarget_cards_to_nearer_goal` -- cheaper to drive than going
# through the full `generate_paths_payload_for_profile` path -- since no
# existing test in the suite called this function with `roles=` before this
# task, or asserted `resolve_roles_for_profile` is/is not called depending on
# whether `roles` was supplied.

_PM_TRACK = TrackRecord(track_id="product", display_name="Product", function="Product")
PM = LevelRecord(
    level_id="prod.pm",
    track_id=_PM_TRACK.track_id,
    ordinal=3,
    canonical_title="Product Manager",
    track=_PM_TRACK,
    seniority_rank=3,
)


def _patched(fn, roles=None, resolve_titles: bool = True):
    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: _BY_ID.get(str(lid)),
    ), patch(
        "app.services.bff_trajectory_catalog.lookup_level",
        side_effect=lambda t: _BY_TITLE.get((t or "").strip().lower())
        if resolve_titles
        else None,
    ), patch(
        "app.services.bff_trajectory_catalog.resolve_roles_for_profile",
        return_value=ResolvedRoles(start=SDE1, target=CTO),
    ) as spy:
        result = fn()
    return result, spy


def test_roles_none_resolves_internally_exactly_like_before() -> None:
    """`roles=None` must produce identical behaviour to before: the internal
    `resolve_roles_for_profile` call is a spy here, and it MUST be called when
    `roles` is omitted -- this is the property every existing caller of
    `retarget_cards_to_nearer_goal` (which never passes `roles`) relies on."""
    paths, items = _s3_inputs()
    (out, rc), spy = _patched(
        lambda: retarget_cards_to_nearer_goal(_profile(), paths, items, _reality_check())
    )
    spy.assert_called_once_with(_profile())
    assert rc["retargetedToNearerGoal"] is True
    assert out[0]["catalogTrajectoryId"] == "t_em"


def test_roles_supplied_skips_the_internal_resolve() -> None:
    """The mirror image: when the caller supplies an already-resolved `roles`
    (as `generate_paths_payload_for_profile` does with the adjudicated
    result), the internal `resolve_roles_for_profile` spy must NOT be
    called -- the supplied value is what must drive scoring, not a
    freshly-resolved deterministic one that would silently shadow it."""
    paths, items = _s3_inputs()
    supplied = ResolvedRoles(start=SDE1, target=CTO)
    (out, rc), spy = _patched(
        lambda: retarget_cards_to_nearer_goal(
            _profile(), paths, items, _reality_check(), roles=supplied
        )
    )
    spy.assert_not_called()
    assert rc["retargetedToNearerGoal"] is True


def test_supplied_roles_actually_changes_the_retargeted_score() -> None:
    """A supplied `roles` must reach the scoring, not merely be accepted and
    ignored. `roles.start` feeds `_identity_with_tier`'s start-relationship
    adjustment (an off-track start costs
    `trajectory_identity_start_offtrack_penalty`), so swapping the supplied
    start level for one on a DIFFERENT track from the catalog row's own
    start_level_id must move `matchScorePct` on the re-targeted card."""

    def run_with(start_level):
        paths, items = _s3_inputs()
        with patch(
            "app.services.movement_classify.get_level_by_id",
            side_effect=lambda lid: _BY_ID.get(str(lid)),
        ), patch(
            "app.services.bff_trajectory_catalog.lookup_level",
            side_effect=lambda t: _BY_TITLE.get((t or "").strip().lower()),
        ):
            out, _rc = retarget_cards_to_nearer_goal(
                _profile(),
                paths,
                items,
                _reality_check(),
                roles=ResolvedRoles(start=start_level, target=CTO),
            )
        return next(c for c in out if c["catalogTrajectoryId"] == "t_em")

    same_track = run_with(SDE1)
    off_track = run_with(PM)
    assert same_track["matchScorePct"] != off_track["matchScorePct"], (
        "a supplied roles.start on a different track from the catalog row's "
        "own start must change the re-targeted score -- otherwise the "
        "parameter is accepted but not load-bearing"
    )


def test_a_null_start_leg_degrades_sanely_rather_than_raising() -> None:
    """Adjudication can floor a leg to `None` -- the 14/128 measurement puts
    this at roughly 11% of escalated legs. `retarget_cards_to_nearer_goal`
    must degrade sanely (unresolved-start scoring, matchTier reflects it)
    rather than raising when `roles.start` is `None`."""
    paths, items = _s3_inputs()
    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: _BY_ID.get(str(lid)),
    ), patch(
        "app.services.bff_trajectory_catalog.lookup_level",
        side_effect=lambda t: _BY_TITLE.get((t or "").strip().lower()),
    ):
        out, rc = retarget_cards_to_nearer_goal(
            _profile(),
            paths,
            items,
            _reality_check(),
            roles=ResolvedRoles(start=None, target=CTO),
        )
    assert rc["retargetedToNearerGoal"] is True
    assert len(out) == len(paths)
    for card in out:
        assert isinstance(card.get("matchScorePct"), int)
        assert 0 <= card["matchScorePct"] <= 100
