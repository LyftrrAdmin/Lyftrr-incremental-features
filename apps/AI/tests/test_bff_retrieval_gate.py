"""Unit tests for BFF retrieval confidence gate."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import patch

from app.services.bff_retrieval_gate import (
    FallbackReason,
    assess_bff_retrieval_sufficiency,
    collect_near_miss_titles,
)
from tests.conftest import make_profile, make_trajectory_item


def _settings(
    *,
    min_rank: float = 40.0,
    min_profile_fit: float = 60.0,
    fallback_on_unknown_target: bool = True,
) -> SimpleNamespace:
    return SimpleNamespace(
        trajectory_bff_min_rank=min_rank,
        trajectory_bff_min_profile_fit=min_profile_fit,
        trajectory_bff_fallback_on_unknown_target=fallback_on_unknown_target,
    )


def test_empty_merged_is_insufficient() -> None:
    profile = make_profile(current_role="SDE-1", target_role="Staff Engineer")
    assessment = assess_bff_retrieval_sufficiency(profile, [], _settings())
    assert not assessment.sufficient
    assert assessment.reason == FallbackReason.EMPTY_RETRIEVAL


def test_unknown_target_role_triggers_fallback() -> None:
    profile = make_profile(
        current_role="SDE-1",
        target_role="Chief Quantum Strategist",
    )
    item = make_trajectory_item(
        trajectory_id="traj_x",
        title="Some path",
        start_title="SDE-1",
        target_title="Chief Quantum Strategist",
        rank=90.0,
    )
    merged = [(item, 95.0)]

    with patch(
        "app.services.bff_retrieval_gate.resolve_profile_roles",
    ) as mock_resolve:
        mock_resolve.return_value = SimpleNamespace(start=object(), target=None)
        assessment = assess_bff_retrieval_sufficiency(profile, merged, _settings())

    assert not assessment.sufficient
    assert assessment.reason == FallbackReason.UNKNOWN_TARGET_ROLE
    assert not assessment.target_taxonomy_resolved


def test_low_retrieval_rank_triggers_fallback() -> None:
    profile = make_profile(current_role="SDE-1", target_role="Staff Engineer")
    item = make_trajectory_item(
        trajectory_id="traj_x",
        title="Weak rank path",
        rank=30.0,
    )
    merged = [(item, 85.0)]
    assessment = assess_bff_retrieval_sufficiency(profile, merged, _settings())
    assert not assessment.sufficient
    assert assessment.reason == FallbackReason.LOW_RETRIEVAL_RANK


def test_low_profile_fit_triggers_fallback() -> None:
    profile = make_profile(current_role="SDE-1", target_role="Staff Engineer")
    item = make_trajectory_item(
        trajectory_id="traj_x",
        title="Weak fit path",
        rank=80.0,
    )
    merged = [(item, 50.0)]
    assessment = assess_bff_retrieval_sufficiency(profile, merged, _settings())
    assert not assessment.sufficient
    assert assessment.reason == FallbackReason.LOW_PROFILE_FIT
    assert assessment.top_profile_fit == 50.0


def test_combined_fit_below_threshold_triggers_low_profile_fit() -> None:
    """Gate uses combined_fit in merged tuple — low combined score triggers fallback."""
    profile = make_profile(
        current_role="Software Engineer",
        target_role="Staff Engineer",
        skills=("fintech", "stakeholder_mgmt"),
    )
    item = make_trajectory_item(
        trajectory_id="traj_eng",
        title="SWE to Staff",
        rank=85.0,
    )
    merged = [(item, 35.0)]
    assessment = assess_bff_retrieval_sufficiency(profile, merged, _settings())
    assert not assessment.sufficient
    assert assessment.reason == FallbackReason.LOW_PROFILE_FIT


def test_all_checks_pass_is_sufficient() -> None:
    profile = make_profile(current_role="SDE-1", target_role="Staff Engineer")
    item = make_trajectory_item(
        trajectory_id="traj_x",
        title="Good path",
        rank=80.0,
    )
    merged = [(item, 85.0)]
    assessment = assess_bff_retrieval_sufficiency(profile, merged, _settings())
    assert assessment.sufficient
    assert assessment.reason is None


def test_collect_near_miss_titles_dedupes() -> None:
    items = [
        (
            make_trajectory_item(
                trajectory_id="a",
                title="Path A",
                rank=50.0,
            ),
            50.0,
        ),
        (
            make_trajectory_item(
                trajectory_id="b",
                title="Path A",
                rank=45.0,
            ),
            45.0,
        ),
        (
            make_trajectory_item(
                trajectory_id="c",
                title="Path C",
                rank=40.0,
            ),
            40.0,
        ),
    ]
    titles = collect_near_miss_titles(items, limit=3)
    assert titles == ["Path A", "Path C"]
