"""Tests for milestone LLM fallback when catalog mapping fails."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.services.bff_trajectory_catalog import ProfileFields
from app.services.trajectory_milestone_fallback import milestones_payload_with_fallback


@pytest.mark.asyncio
async def test_catalog_map_success_skips_llm() -> None:
    profile = ProfileFields(current_role="SDE-1", target_role="Staff Engineer")
    catalog_payload = {
        "stages": [{"number": 1, "name": "Foundation", "milestones": [], "skills": []}],
        "detailsCache": {},
    }

    with patch(
        "app.services.trajectory_milestone_fallback.milestones_payload_for_catalog_id",
        new=AsyncMock(return_value=catalog_payload),
    ), patch(
        "app.services.trajectory_milestone_fallback.generate_milestones_payload_llm",
        new=AsyncMock(),
    ) as mock_llm:
        out = await milestones_payload_with_fallback("traj_abc", profile)

    assert out == catalog_payload
    mock_llm.assert_not_called()


@pytest.mark.asyncio
async def test_catalog_miss_uses_llm() -> None:
    profile = ProfileFields(current_role="SDE-1", target_role="Staff Engineer")
    llm_payload = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "timelineLabel": "0-6 months",
                "milestones": [
                    {
                        "sortOrder": 1,
                        "name": "Lead a project",
                        "description": "Take ownership",
                        "rationale": "Build credibility",
                        "recommendedActions": ["Talk to manager"],
                        "careerValueInr": 400_000,
                    }
                ],
                "skills": [{"name": "Leadership"}],
            }
        ],
        "detailsCache": {"skillGaps": [], "yearByYear": [], "skillProgress": []},
    }

    with patch(
        "app.services.trajectory_milestone_fallback.milestones_payload_for_catalog_id",
        new=AsyncMock(return_value=None),
    ), patch(
        "app.services.trajectory_milestone_fallback.get_settings",
    ) as mock_settings, patch(
        "app.services.trajectory_milestone_fallback.generate_milestones_payload_llm",
        new=AsyncMock(return_value=llm_payload),
    ) as mock_llm:
        mock_settings.return_value.trajectory_bff_llm_fallback = True
        out = await milestones_payload_with_fallback("traj_missing", profile)

    assert out == llm_payload
    mock_llm.assert_called_once()


@pytest.mark.asyncio
async def test_both_catalog_and_llm_fail_returns_none() -> None:
    profile = ProfileFields(current_role="SDE-1", target_role="Staff Engineer")

    with patch(
        "app.services.trajectory_milestone_fallback.milestones_payload_for_catalog_id",
        new=AsyncMock(return_value=None),
    ), patch(
        "app.services.trajectory_milestone_fallback.get_settings",
    ) as mock_settings, patch(
        "app.services.trajectory_milestone_fallback.generate_milestones_payload_llm",
        new=AsyncMock(return_value=None),
    ):
        mock_settings.return_value.trajectory_bff_llm_fallback = True
        out = await milestones_payload_with_fallback("traj_missing", profile)

    assert out is None
