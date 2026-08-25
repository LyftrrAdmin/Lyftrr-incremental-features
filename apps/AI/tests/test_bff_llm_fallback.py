"""Tests for BFF LLM catalog fallback."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from app.services.bff_trajectory_catalog import ProfileFields, generate_path_cards_for_profile
from tests.conftest import FakeAsyncConn, FakePool, make_trajectory_item


def _default_settings() -> SimpleNamespace:
    return SimpleNamespace(
        trajectory_bff_llm_fallback=True,
        trajectory_bff_min_rank=40.0,
        trajectory_bff_min_profile_fit=60.0,
        trajectory_bff_fallback_on_unknown_target=True,
    )


@pytest.mark.asyncio
async def test_empty_retrieval_triggers_llm_fallback() -> None:
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Staff Engineer",
        industry="Technology",
    )
    generated = make_trajectory_item(
        trajectory_id="traj_gen_abc",
        title="SDE-1 to Staff Engineer",
        start_title="Software Engineer I",
        target_title="Staff Engineer",
        document={"is_generated": True, "profile_fingerprint": "fp"},
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths",
        new=AsyncMock(return_value=[]),
    ), patch(
        "app.services.bff_trajectory_catalog.get_pool",
        new=AsyncMock(return_value=FakePool(FakeAsyncConn())),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(return_value=generated),
    ), patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        out = await generate_path_cards_for_profile(profile)

    assert len(out) == 1
    assert out[0]["catalogTrajectoryId"] == "traj_gen_abc"


@pytest.mark.asyncio
async def test_low_profile_fit_triggers_llm_fallback() -> None:
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Staff Engineer",
        industry="Technology",
    )
    weak_hit = make_trajectory_item(
        trajectory_id="traj_weak",
        title="Unrelated path",
        start_title="Accountant",
        target_title="Designer",
        rank=80.0,
    )
    generated = make_trajectory_item(
        trajectory_id="traj_gen_fit",
        title="SDE-1 to Staff Engineer",
        start_title="SDE-1",
        target_title="Staff Engineer",
        document={"is_generated": True},
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths",
        new=AsyncMock(return_value=[(weak_hit, 45.0)]),
    ), patch(
        "app.services.bff_trajectory_catalog.get_pool",
        new=AsyncMock(return_value=FakePool(FakeAsyncConn())),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(return_value=generated),
    ) as mock_ensure, patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        out = await generate_path_cards_for_profile(profile)

    mock_ensure.assert_called_once()
    assert out[0]["catalogTrajectoryId"] == "traj_gen_fit"
    assert out[0]["matchScorePct"] == 100
    assert any(card["catalogTrajectoryId"] == "traj_weak" for card in out)


@pytest.mark.asyncio
async def test_unknown_target_triggers_llm_fallback_with_retrieval_hits() -> None:
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Chief Quantum Strategist",
        industry="Technology",
    )
    hit = make_trajectory_item(
        trajectory_id="traj_hit",
        title="Generic path",
        rank=90.0,
    )
    generated = make_trajectory_item(
        trajectory_id="traj_gen_unknown",
        title="SDE-1 to Chief Quantum Strategist",
        document={"is_generated": True},
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths",
        new=AsyncMock(return_value=[(hit, 90.0)]),
    ), patch(
        "app.services.bff_retrieval_gate.resolve_profile_roles",
    ) as mock_roles, patch(
        "app.services.bff_trajectory_catalog.get_pool",
        new=AsyncMock(return_value=FakePool(FakeAsyncConn())),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(return_value=generated),
    ) as mock_ensure, patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        mock_roles.return_value = SimpleNamespace(start=object(), target=None)
        out = await generate_path_cards_for_profile(profile)

    mock_ensure.assert_called_once()
    assert out[0]["catalogTrajectoryId"] == "traj_gen_unknown"


@pytest.mark.asyncio
async def test_low_rank_triggers_llm_fallback() -> None:
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Staff Engineer",
    )
    weak_rank = make_trajectory_item(
        trajectory_id="traj_low_rank",
        title="Staff path",
        start_title="SDE-1",
        target_title="Staff Engineer",
        rank=25.0,
    )
    generated = make_trajectory_item(
        trajectory_id="traj_gen_rank",
        title="Generated",
        document={"is_generated": True},
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths",
        new=AsyncMock(return_value=[(weak_rank, 85.0)]),
    ), patch(
        "app.services.bff_trajectory_catalog.get_pool",
        new=AsyncMock(return_value=FakePool(FakeAsyncConn())),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(return_value=generated),
    ) as mock_ensure, patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        out = await generate_path_cards_for_profile(profile)

    mock_ensure.assert_called_once()
    assert out[0]["catalogTrajectoryId"] == "traj_gen_rank"


@pytest.mark.asyncio
async def test_unknown_target_llm_failure_uses_profile_stub_not_catalog_slice() -> None:
    profile = ProfileFields(
        current_role="Senior Software Engineer",
        target_role="Chief Financial Officer",
        industry="Information Technology",
    )
    hit = make_trajectory_item(
        trajectory_id="traj_hit",
        title="Senior Software Engineer to Staff Engineer",
        rank=90.0,
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths",
        new=AsyncMock(return_value=[(hit, 90.0)]),
    ), patch(
        "app.services.bff_retrieval_gate.resolve_profile_roles",
    ) as mock_roles, patch(
        "app.services.bff_trajectory_catalog.get_pool",
        new=AsyncMock(return_value=FakePool(FakeAsyncConn())),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(side_effect=RuntimeError("persist failed")),
    ), patch(
        "app.services.bff_trajectory_catalog.paths_from_catalog_slice",
        new=AsyncMock(),
    ) as mock_slice, patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        mock_roles.return_value = SimpleNamespace(start=object(), target=None)
        out = await generate_path_cards_for_profile(profile)

    mock_slice.assert_not_called()
    assert len(out) >= 1
    assert "Chief Financial Officer" in out[0]["pathName"]


@pytest.mark.asyncio
async def test_sufficient_retrieval_returns_catalog_without_llm() -> None:
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Staff Engineer",
    )
    good = make_trajectory_item(
        trajectory_id="traj_good",
        title="SDE-1 to Staff Engineer",
        start_title="SDE-1",
        target_title="Staff Engineer",
        rank=80.0,
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths",
        new=AsyncMock(return_value=[(good, 85.0)]),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(),
    ) as mock_ensure, patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        out = await generate_path_cards_for_profile(profile)

    mock_ensure.assert_not_called()
    assert out[0]["catalogTrajectoryId"] == "traj_good"


@pytest.mark.asyncio
async def test_switch_careers_mixes_requested_ai_path_with_catalog() -> None:
    profile = ProfileFields(
        current_role="Software Development Engineer",
        target_role="Chief Financial Officer",
        movement_type="switch_careers",
    )
    curated = make_trajectory_item(
        trajectory_id="traj_em",
        title="SDE to Engineering Team Lead",
        start_title="SDE",
        target_title="Engineering Team Lead",
        rank=80.0,
        document={"source_attribution": ["Expert review"]},
    )
    generated = make_trajectory_item(
        trajectory_id="traj_gen_cfo",
        title="SDE to Chief Financial Officer",
        start_title="SDE",
        target_title="Chief Financial Officer",
        document={
            "source_attribution": ["AI-generated on demand"],
            "is_generated": True,
            "difficulty": "challenging",
            "target_role": {
                "salary_range_inr": {"tier_2": {"min": 4_000_000, "max": 8_000_000}},
            },
        },
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths",
        new=AsyncMock(return_value=[(curated, 85.0)]),
    ), patch(
        "app.services.bff_trajectory_catalog.get_pool",
        new=AsyncMock(return_value=FakePool(FakeAsyncConn())),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(return_value=generated),
    ) as mock_ensure, patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        out = await generate_path_cards_for_profile(profile)

    mock_ensure.assert_called_once()
    assert out[0]["catalogTrajectoryId"] == "traj_gen_cfo"
    assert out[0]["matchScorePct"] == 100
    assert out[0]["source"] == "ai"
    assert any(card["catalogTrajectoryId"] == "traj_em" for card in out)
