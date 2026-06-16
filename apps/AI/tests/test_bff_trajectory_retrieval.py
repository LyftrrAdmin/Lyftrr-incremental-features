"""Tests for BFF profile-based trajectory retrieval helpers."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.services.bff_trajectory_catalog import (
    ProfileFields,
    build_profile_search_query,
    paths_from_catalog_slice,
    profile_role_like_patterns,
    retrieve_merged_paths,
    score_trajectory_dual_fit,
    score_trajectory_for_profile,
)
from app.services.movement_classify import Movement, classify_movement, filter_catalog_by_movement
from app.services.taxonomy.loader import resolve_profile_roles
from tests.conftest import FakeAsyncConn, FakePool, make_profile, make_trajectory_item


def test_build_profile_search_query_includes_roles_without_path_to() -> None:
    profile = make_profile(
        current_role="Software Engineer",
        target_role="System Architect",
    )
    q = build_profile_search_query(profile)
    assert "Software Engineer" in q
    assert "System Architect" in q
    assert "Software Engineer to System Architect" in q
    assert "path to" not in q.lower()


def test_build_profile_search_query_empty_profile_default() -> None:
    assert (
        build_profile_search_query(ProfileFields())
        == "software engineer career progression India"
    )


def test_profile_role_like_patterns_frontend_full_stack() -> None:
    profile = make_profile(
        current_role="Frontend Developer",
        target_role="Full Stack Developer",
    )
    patterns = profile_role_like_patterns(profile)
    assert "%Frontend Developer%" in patterns
    assert "%Full Stack Developer%" in patterns
    assert "%%" not in patterns


def test_profile_role_like_patterns_includes_taxonomy_sde_aliases() -> None:
    profile = make_profile(current_role="SDE-1", target_role="Staff Engineer")
    patterns = profile_role_like_patterns(profile)
    assert "%SDE-1%" in patterns
    assert any("Junior Software Engineer" in p for p in patterns)


def test_profile_role_like_patterns_swe_architect_synonym() -> None:
    profile = make_profile(
        current_role="Software Engineer",
        target_role="System Architect",
    )
    patterns = profile_role_like_patterns(profile)
    assert "%Software Engineer%" in patterns
    assert "%System Architect%" in patterns
    assert "%Technical Architect%" in patterns


def test_profile_role_like_patterns_dedupes() -> None:
    profile = make_profile(
        current_role="Software Engineer",
        target_role="Software Engineer",
    )
    patterns = profile_role_like_patterns(profile)
    assert patterns.count("%Software Engineer%") == 1


def test_score_trajectory_swe_architect_prefers_staff_row() -> None:
    profile = make_profile(
        current_role="Software Engineer",
        target_role="System Architect",
        industry="Technology",
    )
    staff = make_trajectory_item(
        trajectory_id="traj_staff",
        title="Senior Software Engineer to Staff Engineer",
        start_title="Senior Software Engineer",
        target_title="Staff Engineer",
        target_aliases=["Technical Architect"],
    )
    pm = make_trajectory_item(
        trajectory_id="traj_pm",
        title="Software Engineer to Product Manager",
        start_title="Software Engineer",
        target_title="Product Manager",
    )
    assert score_trajectory_for_profile(profile, staff) > score_trajectory_for_profile(
        profile, pm
    )


def test_score_trajectory_frontend_full_stack_prefers_alias_row() -> None:
    profile = make_profile(
        current_role="Frontend Developer",
        target_role="Full Stack Developer",
    )
    full_stack = make_trajectory_item(
        trajectory_id="traj_fs",
        title="Software Engineer to Product Manager",
        start_title="Software Engineer",
        target_title="Product Manager",
        start_aliases=["Full Stack Developer"],
    )
    unrelated = make_trajectory_item(
        trajectory_id="traj_data",
        title="Data Analyst to Data Scientist",
        start_title="Data Analyst",
        target_title="Data Scientist",
        industry="Cross-Industry",
    )
    assert score_trajectory_for_profile(profile, full_stack) > score_trajectory_for_profile(
        profile, unrelated
    )


def test_score_trajectory_missing_roles_does_not_crash() -> None:
    item = make_trajectory_item(
        trajectory_id="t1",
        title="Any Path",
        start_title="Role A",
        target_title="Role B",
    )
    score = score_trajectory_for_profile(ProfileFields(), item)
    assert score == 0.0


def test_movement_filter_drops_cross_track_for_vertical_profile() -> None:
    roles = resolve_profile_roles("SDE-1", "Staff Engineer")
    assert classify_movement(roles.start, roles.target) == Movement.VERTICAL
    vertical_row = make_trajectory_item(
        trajectory_id="traj_vertical",
        title="SDE-1 to Staff",
        start_title="Software Engineer I",
        target_title="Staff Engineer",
        document={
            "start_level_id": "product_ic_eng.sde_1",
            "target_level_id": "product_ic_eng.sde_3",
        },
    )
    pm_row = make_trajectory_item(
        trajectory_id="traj_pm",
        title="SDE to PM",
        start_title="Software Engineer",
        target_title="Product Manager",
        document={"target_level_id": "product_management.pm"},
    )
    filtered = filter_catalog_by_movement(
        [vertical_row, pm_row],
        Movement.VERTICAL,
        roles,
    )
    ids = [str(it.trajectory_id) for it in filtered]
    assert "traj_vertical" in ids
    assert "traj_pm" not in ids


@pytest.mark.asyncio
async def test_retrieve_merged_paths_passes_role_patterns_and_query() -> None:
    profile = make_profile(
        current_role="SDE-1",
        target_role="Staff Engineer",
        industry="Technology",
    )
    captured: dict = {}

    async def fake_search(conn, **kwargs):
        captured.update(kwargs)
        item = make_trajectory_item(
            trajectory_id="t1",
            title="Test",
            start_title="Software Engineer I",
            target_title="Staff Engineer",
            rank=80.0,
        )
        return kwargs.get("q", ""), [item], []

    async def fake_dense(conn, query_text):
        captured["dense_q"] = query_text
        return {}

    with patch(
        "app.services.bff_trajectory_catalog.get_pool",
        return_value=FakePool(FakeAsyncConn()),
    ), patch(
        "app.services.bff_trajectory_catalog.fetch_trajectory_search",
        new=AsyncMock(side_effect=fake_search),
    ), patch(
        "app.services.bff_trajectory_catalog._dense_id_scores",
        new=AsyncMock(side_effect=fake_dense),
    ):
        out = await retrieve_merged_paths(profile)

    assert captured.get("extra_like_patterns")
    assert "%SDE-1%" in captured["extra_like_patterns"]
    assert captured.get("transition_type") == "vertical_growth"
    assert captured.get("industry") == "Technology"
    assert "path to" not in (captured.get("dense_q") or "").lower()
    assert len(out) <= 4


@pytest.mark.asyncio
async def test_paths_from_catalog_slice_industry_filtered_and_ranked() -> None:
    tech_staff = make_trajectory_item(
        trajectory_id="traj_staff",
        title="Senior Software Engineer to Staff Engineer",
        start_title="Senior Software Engineer",
        target_title="Staff Engineer",
        target_aliases=["Technical Architect"],
        industry="Information Technology",
    )
    tech_pm = make_trajectory_item(
        trajectory_id="traj_pm",
        title="Software Engineer to Product Manager",
        start_title="Software Engineer",
        target_title="Product Manager",
        industry="Information Technology",
    )
    cross = make_trajectory_item(
        trajectory_id="traj_data",
        title="Data Analyst to Data Scientist",
        start_title="Data Analyst",
        target_title="Data Scientist",
        industry="Cross-Industry",
    )

    call_count = 0

    async def fake_search(conn, *, industry=None, **kwargs):
        nonlocal call_count
        call_count += 1
        if industry:
            return "", [tech_staff, tech_pm], []
        return "", [tech_staff, tech_pm, cross], []

    profile = make_profile(
        current_role="Software Engineer",
        target_role="System Architect",
        industry="Technology",
    )

    with patch(
        "app.services.bff_trajectory_catalog.get_pool",
        return_value=FakePool(FakeAsyncConn()),
    ), patch(
        "app.services.bff_trajectory_catalog.fetch_trajectory_search",
        new=AsyncMock(side_effect=fake_search),
    ):
        out = await paths_from_catalog_slice(profile, limit=4)

    ids = [p["catalogTrajectoryId"] for p in out]
    assert "traj_data" not in ids
    assert out[0]["isBestMatch"] is True
    assert len(out) <= 4
    assert call_count == 1


@pytest.mark.asyncio
async def test_paths_from_catalog_slice_different_profiles_different_order() -> None:
    swe_pm = make_trajectory_item(
        trajectory_id="traj_pm",
        title="Software Engineer to Product Manager",
        start_title="Software Engineer",
        target_title="Product Manager",
    )
    staff = make_trajectory_item(
        trajectory_id="traj_staff",
        title="Senior Software Engineer to Staff Engineer",
        start_title="Senior Software Engineer",
        target_title="Staff Engineer",
        target_aliases=["Technical Architect"],
    )

    async def fake_search(conn, **kwargs):
        return "", [swe_pm, staff], []

    profile_a = make_profile(
        current_role="Software Engineer",
        target_role="System Architect",
        industry="Technology",
    )
    profile_b = make_profile(
        current_role="Frontend Developer",
        target_role="Full Stack Developer",
        industry="Technology",
    )

    with patch(
        "app.services.bff_trajectory_catalog.get_pool",
        return_value=FakePool(FakeAsyncConn()),
    ), patch(
        "app.services.bff_trajectory_catalog.fetch_trajectory_search",
        new=AsyncMock(side_effect=fake_search),
    ):
        out_a = await paths_from_catalog_slice(profile_a, limit=4)
        out_b = await paths_from_catalog_slice(profile_b, limit=4)

    assert out_a[0]["catalogTrajectoryId"] != out_b[0]["catalogTrajectoryId"] or (
        out_a[0]["matchScorePct"] != out_b[0]["matchScorePct"]
    )


def test_dual_fit_eng_path_loses_with_fintech_skills() -> None:
    profile = make_profile(
        current_role="Software Engineer",
        target_role="Chief Financial Officer",
        skills=("fintech", "stakeholder_mgmt", "strategic_thinking"),
    )
    eng_path = make_trajectory_item(
        trajectory_id="traj_eng",
        title="Software Engineer to Staff Engineer",
        start_title="Software Engineer",
        target_title="Staff Engineer",
        document={
            "start_role": {
                "key_skills": [
                    {"skill": "Python", "skill_key": "python"},
                    {"skill": "System Design", "skill_key": "system_design"},
                ]
            },
            "target_role": {
                "key_skills": [
                    {"skill": "System Design", "skill_key": "system_design"},
                    {"skill": "DevOps", "skill_key": "devops"},
                ]
            },
        },
    )
    finance_path = make_trajectory_item(
        trajectory_id="traj_fin",
        title="Analyst to CFO",
        start_title="Financial Analyst",
        target_title="Chief Financial Officer",
        document={
            "start_role": {
                "key_skills": [
                    {"skill": "Fintech", "skill_key": "fintech"},
                    {"skill": "Data Analysis", "skill_key": "data_analysis"},
                ]
            },
            "target_role": {
                "key_skills": [
                    {"skill": "Stakeholder Management", "skill_key": "stakeholder_mgmt"},
                    {"skill": "Strategic Thinking", "skill_key": "strategic_thinking"},
                    {"skill": "Fundraising", "skill_key": "fundraising"},
                ]
            },
        },
    )
    eng_dual = score_trajectory_dual_fit(profile, eng_path)
    fin_dual = score_trajectory_dual_fit(profile, finance_path)
    assert eng_dual.skill_fit is not None
    assert eng_dual.skill_fit < 50.0
    assert fin_dual.combined_fit > eng_dual.combined_fit


def test_dual_fit_skips_skill_leg_without_profile_skills() -> None:
    profile = make_profile(
        current_role="Software Engineer",
        target_role="Staff Engineer",
    )
    item = make_trajectory_item(
        trajectory_id="t1",
        title="SWE to Staff",
        start_title="Software Engineer",
        target_title="Staff Engineer",
    )
    dual = score_trajectory_dual_fit(profile, item)
    assert dual.skill_fit is None
    assert dual.combined_fit == dual.role_fit
