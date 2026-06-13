"""Tests for scoped stage recalculation."""

from __future__ import annotations

import pytest

from app.internal_trajectory_schemas import ScopedRecalcScope
from app.services.trajectory_scoped_recalc import scoped_recalc_stage
from tests.conftest import make_profile


def _current_trajectory() -> dict:
    return {
        "catalogTrajectoryId": "traj_test",
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "timelineLabel": "6m",
                "milestones": [
                    {
                        "sortOrder": 1,
                        "name": "Existing milestone",
                        "status": "in_progress",
                        "recommendedActions": ["Keep going"],
                    }
                ],
                "skills": [{"name": "Python"}],
            },
            {
                "number": 2,
                "name": "Growth",
                "timelineLabel": "6m",
                "milestones": [{"sortOrder": 1, "name": "Future milestone"}],
                "skills": [{"name": "Leadership"}],
            },
        ],
        "detailsCache": {"skillGaps": []},
    }


@pytest.mark.asyncio
async def test_scoped_recalc_returns_single_stage_and_patch() -> None:
    result = await scoped_recalc_stage(
        make_profile(),
        ScopedRecalcScope(stageNumber=1),
        "manual",
        _current_trajectory(),
    )
    assert result["stage"]["name"] == "Foundation"
    assert len(result["stage"]["milestones"]) >= 1
    assert "thisWeekActions" in result["detailsCachePatch"]
    assert len(result["detailsCachePatch"]["thisWeekActions"]) == 3


@pytest.mark.asyncio
async def test_scoped_recalc_finds_stage_by_name() -> None:
    result = await scoped_recalc_stage(
        make_profile(),
        ScopedRecalcScope(stageName="Growth"),
        "session_completed",
        _current_trajectory(),
    )
    assert result["stage"]["number"] == 2


@pytest.mark.asyncio
async def test_scoped_recalc_invalid_scope_raises() -> None:
    from fastapi import HTTPException

    with pytest.raises(HTTPException) as exc_info:
        await scoped_recalc_stage(
            make_profile(),
            ScopedRecalcScope(stageNumber=99),
            "manual",
            _current_trajectory(),
        )
    detail = exc_info.value.detail
    assert isinstance(detail, dict)
    assert detail["errorCode"] == "INVALID_SCOPE"
    assert detail["retryable"] is False
