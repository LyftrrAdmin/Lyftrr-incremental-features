"""Tests for drift-aware trajectory regeneration."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException

from app.internal_trajectory_schemas import DriftContext, FOCUS_ACTION_COUNT, StageDelta
from app.services.trajectory_drift import (
    build_drift_prompt_text,
    drift_regen_trajectory,
)
from tests.conftest import make_profile


def _current_trajectory() -> dict:
    return {
        "catalogTrajectoryId": "traj_eng_swe_to_product_manager",
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "timelineLabel": "6m",
                "milestones": [
                    {
                        "sortOrder": 1,
                        "name": "Completed item",
                        "status": "done",
                    }
                ],
                "skills": [{"name": "Python"}],
            }
        ],
        "detailsCache": {},
    }


def test_build_drift_prompt_includes_metadata() -> None:
    drift = DriftContext(
        sinceGeneratedAt="2026-01-01T00:00:00Z",
        sessionsSinceLastRun=2,
        milestonesCompleted=["Completed item"],
        skillsAcquired=["Leadership"],
        stageDeltas=[
            StageDelta(
                stageNumber=1,
                stageName="Foundation",
                milestonesCompleted=1,
            )
        ],
        trajectoryProgressPct=35.0,
    )
    prompt = build_drift_prompt_text(
        make_profile(),
        drift,
        _current_trajectory(),
    )
    assert "Sessions since last run: 2" in prompt
    assert "Completed item" in prompt
    assert "Leadership" in prompt
    assert "trajectory progress pct: 35.0" in prompt.lower()


@pytest.mark.asyncio
async def test_drift_regen_catalog_fallback_shape() -> None:
    fake_payload = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "timelineLabel": "6m",
                "milestones": [{"sortOrder": 1, "name": "M1"}],
                "skills": [{"name": "Python"}],
            }
        ],
        "detailsCache": {"skillGaps": []},
    }
    drift = DriftContext(sessionsSinceLastRun=1, trajectoryProgressPct=20.0)
    with patch(
        "app.services.trajectory_drift._llm_available",
        return_value=False,
    ), patch(
        "app.services.trajectory_drift.milestones_payload_for_catalog_id",
        new=AsyncMock(return_value=fake_payload),
    ):
        out = await drift_regen_trajectory(
            make_profile(),
            "traj_eng_swe_to_product_manager",
            drift,
            _current_trajectory(),
        )
    assert "stages" in out
    assert "detailsCache" in out
    assert len(out["detailsCache"]["thisWeekActions"]) == FOCUS_ACTION_COUNT


@pytest.mark.asyncio
async def test_drift_regen_missing_catalog_raises() -> None:
    drift = DriftContext()
    with patch(
        "app.services.trajectory_drift._llm_available",
        return_value=False,
    ), patch(
        "app.services.trajectory_drift.milestones_payload_for_catalog_id",
        new=AsyncMock(return_value=None),
    ):
        with pytest.raises(HTTPException) as exc_info:
            await drift_regen_trajectory(
                make_profile(),
                "missing_id",
                drift,
                _current_trajectory(),
            )
    detail = exc_info.value.detail
    assert isinstance(detail, dict)
    assert detail["errorCode"] == "CATALOG_NOT_FOUND"
