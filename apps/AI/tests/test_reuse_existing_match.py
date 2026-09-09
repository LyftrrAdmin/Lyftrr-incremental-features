"""Regression tests for _find_existing_catalog_match_for_request.

Covers the bug where a good catalog match (curated or previously generated)
for the literal stated current->target pair was ignored by the numeric
retrieval-confidence gate, causing a fresh LLM card to be generated for the
same pair -- which then shadowed the perfectly good existing row as a
"near duplicate" of the thing we just created. Reusing the existing row
directly avoids the wasted LLM call and preserves its real source label
(curated vs ai) and its real computed score, instead of forcing 100%/"ai".

Also covers the follow-up regression: a near-duplicate title alone isn't
enough to trust a candidate -- a weakly retrieved item (low own rank/fit)
that happens to share vocabulary with the stated pair must still fall
through to the LLM fallback, not be reused blindly.
"""

from __future__ import annotations

from types import SimpleNamespace

from app.services.bff_trajectory_catalog import (
    _find_existing_catalog_match_for_request,
    _path_source,
)
from tests.conftest import make_profile, make_trajectory_item


def _settings(min_rank: float = 40.0, min_fit: float = 60.0) -> SimpleNamespace:
    return SimpleNamespace(
        trajectory_bff_min_rank=min_rank,
        trajectory_bff_min_profile_fit=min_fit,
    )


def test_finds_curated_row_matching_stated_pair():
    profile = make_profile(current_role="Staff Engineer", target_role="Engineering Manager")
    curated_item = make_trajectory_item(
        trajectory_id="traj_curated_staff_eng_to_em",
        title="Staff Engineer to Engineering Manager",
        start_title="Staff Engineer",
        target_title="Engineering Manager",
        document={"is_generated": False, "source_attribution": ["Glassdoor India 2026"]},
    )
    match = _find_existing_catalog_match_for_request(profile, [(curated_item, 82.0)], _settings())
    assert match is not None
    item, score = match
    assert item.trajectory_id == "traj_curated_staff_eng_to_em"
    assert score == 82.0
    assert _path_source(item.document or {}) == "curated"


def test_returns_none_when_no_catalog_item_matches():
    profile = make_profile(current_role="Staff Engineer", target_role="Engineering Manager")
    unrelated_item = make_trajectory_item(
        trajectory_id="traj_other",
        title="DevOps Engineer to Chartered Accountant",
        start_title="DevOps Engineer",
        target_title="Chartered Accountant",
        document={},
    )
    match = _find_existing_catalog_match_for_request(profile, [(unrelated_item, 60.0)], _settings())
    assert match is None


def test_returns_none_when_target_role_not_stated():
    profile = make_profile(current_role="Staff Engineer", target_role="")
    item = make_trajectory_item(
        trajectory_id="traj_x",
        title="Staff Engineer to Engineering Manager",
        start_title="Staff Engineer",
        target_title="Engineering Manager",
        document={},
    )
    match = _find_existing_catalog_match_for_request(profile, [(item, 82.0)], _settings())
    assert match is None


def test_prefers_generated_row_labeled_ai_when_that_is_the_only_match():
    profile = make_profile(current_role="Staff Engineer", target_role="Engineering Manager")
    generated_item = make_trajectory_item(
        trajectory_id="traj_gen_x",
        title="Staff Engineer to Engineering Manager",
        start_title="Staff Engineer",
        target_title="Engineering Manager",
        document={"is_generated": True},
    )
    match = _find_existing_catalog_match_for_request(profile, [(generated_item, 90.0)], _settings())
    assert match is not None
    item, _score = match
    assert _path_source(item.document or {}) == "ai"


def test_weakly_retrieved_title_match_is_not_reused():
    """A near-duplicate title with a weak own retrieval rank should NOT be
    reused -- that's exactly the "coincidental text match, low grounding"
    case the LLM fallback exists to catch (regression guard for
    tests/test_bff_llm_fallback.py::test_low_rank_triggers_llm_fallback)."""
    profile = make_profile(current_role="SDE-1", target_role="Staff Engineer")
    weak_item = make_trajectory_item(
        trajectory_id="traj_low_rank",
        title="Staff path",
        start_title="SDE-1",
        target_title="Staff Engineer",
        rank=25.0,  # below the 40.0 min_rank bar
        document={},
    )
    match = _find_existing_catalog_match_for_request(
        profile, [(weak_item, 85.0)], _settings(min_rank=40.0, min_fit=60.0)
    )
    assert match is None


def test_weak_profile_fit_score_is_not_reused():
    profile = make_profile(current_role="SDE-1", target_role="Staff Engineer")
    item = make_trajectory_item(
        trajectory_id="traj_weak_fit",
        title="SDE-1 to Staff Engineer",
        start_title="SDE-1",
        target_title="Staff Engineer",
        rank=90.0,
        document={},
    )
    match = _find_existing_catalog_match_for_request(
        profile, [(item, 45.0)], _settings(min_rank=40.0, min_fit=60.0)
    )
    assert match is None


def test_strong_rank_and_fit_are_reused():
    profile = make_profile(current_role="SDE-1", target_role="Staff Engineer")
    item = make_trajectory_item(
        trajectory_id="traj_strong",
        title="SDE-1 to Staff Engineer",
        start_title="SDE-1",
        target_title="Staff Engineer",
        rank=90.0,
        document={},
    )
    match = _find_existing_catalog_match_for_request(
        profile, [(item, 85.0)], _settings(min_rank=40.0, min_fit=60.0)
    )
    assert match is not None
    assert match[0].trajectory_id == "traj_strong"
