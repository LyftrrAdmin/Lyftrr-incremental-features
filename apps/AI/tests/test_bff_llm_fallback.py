"""Tests for BFF LLM catalog fallback."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.services.bff_trajectory_catalog import ProfileFields, generate_path_cards_for_profile
from tests.conftest import FakeAsyncConn, FakePool, make_trajectory_item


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
    ) as mock_settings:
        mock_settings.return_value.trajectory_bff_llm_fallback = True
        mock_settings.return_value.trajectory_bff_min_rank = 0.0

        out = await generate_path_cards_for_profile(profile)

    assert len(out) == 1
    assert out[0]["catalogTrajectoryId"] == "traj_gen_abc"
