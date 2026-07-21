"""Tests for drift-aware trajectory regeneration."""

from __future__ import annotations

import json
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import HTTPException

from app.internal_trajectory_schemas import DriftContext, FOCUS_ACTION_COUNT, StageDelta
from app.services.trajectory_drift import (
    build_drift_prompt_text,
    drift_regen_trajectory,
)
from tests.conftest import make_profile


def _current_trajectory(*, stage2_open: bool = False) -> dict:
    stages = [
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
    ]
    if stage2_open:
        stages.append(
            {
                "number": 2,
                "name": "Growth",
                "timelineLabel": "6m",
                "milestones": [
                    {
                        "sortOrder": 1,
                        "name": "Open growth",
                        "status": "in_progress",
                        "recommendedActions": ["Ship growth plan"],
                    }
                ],
                "skills": [{"name": "Leadership"}],
            }
        )
    return {
        "catalogTrajectoryId": "traj_eng_swe_to_product_manager",
        "stages": stages,
        "detailsCache": {"skillGaps": [{"name": "Communication"}]},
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
async def test_drift_regen_empty_stages_raises() -> None:
    drift = DriftContext()
    with pytest.raises(HTTPException) as exc_info:
        await drift_regen_trajectory(
            make_profile(),
            "traj_x",
            drift,
            {"stages": [], "detailsCache": {}},
        )
    assert exc_info.value.detail["errorCode"] == "TRAJECTORY_EMPTY"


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
    assert "changeSummary" in out
    assert "significant" in out
    assert len(out["detailsCache"]["thisWeekActions"]) == FOCUS_ACTION_COUNT
    assert len(out["detailsCache"]["thisMonthActions"]) == FOCUS_ACTION_COUNT


@pytest.mark.asyncio
async def test_drift_regen_infers_stage_two() -> None:
    fake_payload = {
        "stages": _current_trajectory(stage2_open=True)["stages"],
        "detailsCache": {"skillGaps": []},
    }
    drift = DriftContext(sessionsSinceLastRun=1, trajectoryProgressPct=40.0)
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
            _current_trajectory(stage2_open=True),
        )
    actions = out["detailsCache"]["thisWeekActions"]
    assert any(int(a.get("stageNumber") or 0) == 2 for a in actions)


@pytest.mark.asyncio
async def test_drift_context_current_stage_override() -> None:
    fake_payload = {
        "stages": _current_trajectory(stage2_open=True)["stages"],
        "detailsCache": {},
    }
    drift = DriftContext(currentStageNumber=2, trajectoryProgressPct=50.0)
    with patch(
        "app.services.trajectory_drift._llm_available",
        return_value=False,
    ), patch(
        "app.services.trajectory_drift.milestones_payload_for_catalog_id",
        new=AsyncMock(return_value=fake_payload),
    ):
        out = await drift_regen_trajectory(
            make_profile(),
            "traj_x",
            drift,
            _current_trajectory(stage2_open=True),
        )
    assert out["detailsCache"]["thisWeekActions"][0]["stageNumber"] == 2


@pytest.mark.asyncio
async def test_drift_regen_llm_success_with_reflection() -> None:
    bad = "not-json"
    good = json.dumps(
        {
            "stages": [
                {
                    "number": 1,
                    "name": "Foundation",
                    "timelineLabel": "6m",
                    "milestones": [{"sortOrder": 1, "name": "M1"}],
                    "skills": [{"name": "Python"}],
                }
            ],
            "detailsCache": {"skillGaps": [{"name": "AWS"}]},
        }
    )
    mock = AsyncMock()
    mock.complete = AsyncMock(side_effect=[bad, good])
    with patch(
        "app.services.trajectory_drift._llm_available", return_value=True
    ), patch(
        "app.services.trajectory_drift.get_chat_provider", return_value=mock
    ), patch(
        "app.services.trajectory_drift._load_catalog_snippet",
        new=AsyncMock(return_value=""),
    ), patch(
        "app.services.trajectory_drift.enrich_milestones_payload",
        new=AsyncMock(side_effect=lambda p, **kwargs: p),
    ):
        out = await drift_regen_trajectory(
            make_profile(),
            "traj_x",
            DriftContext(),
            _current_trajectory(),
        )
    assert out["stages"]
    assert "changeSummary" in out
    assert mock.complete.await_count == 2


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
