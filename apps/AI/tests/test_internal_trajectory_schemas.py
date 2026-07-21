"""Contract tests for LYFTR-47 Adaptive schema fields."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.internal_trajectory_schemas import (
    FOCUS_ACTION_COUNT,
    ChangeSummaryLine,
    CurateFocusResponse,
    DriftContext,
    DriftRegenResponse,
    RefineTrajectoryResponse,
    ThisWeekAction,
)


def test_change_summary_line_aliases() -> None:
    line = ChangeSummaryLine.model_validate(
        {
            "line": "New skill gap added",
            "rationale": "Refine asked for cloud",
            "category": "skill_gap",
            "factIds": ["skill_gap:aws"],
        }
    )
    dumped = line.model_dump(by_alias=True)
    assert dumped["factIds"] == ["skill_gap:aws"]


def test_curate_focus_response_requires_month_and_source() -> None:
    actions = [
        {"action": f"a{i}", "stageName": "Foundation", "stageNumber": 1}
        for i in range(FOCUS_ACTION_COUNT)
    ]
    resp = CurateFocusResponse.model_validate(
        {
            "thisWeekActions": actions,
            "thisMonthActions": actions,
            "focusSource": "llm",
        }
    )
    assert resp.focus_source == "llm"
    assert len(resp.this_month_actions) == FOCUS_ACTION_COUNT


def test_curate_focus_response_rejects_missing_month() -> None:
    actions = [
        ThisWeekAction(action=f"a{i}", stageName="S", stageNumber=1)
        for i in range(FOCUS_ACTION_COUNT)
    ]
    with pytest.raises(ValidationError):
        CurateFocusResponse(thisWeekActions=actions, focusSource="llm")  # type: ignore[call-arg]


def test_drift_and_refine_require_change_summary() -> None:
    with pytest.raises(ValidationError):
        DriftRegenResponse.model_validate({"stages": [], "detailsCache": {}})
    with pytest.raises(ValidationError):
        RefineTrajectoryResponse.model_validate({"stages": [], "detailsCache": {}})

    ok = DriftRegenResponse.model_validate(
        {
            "stages": [],
            "detailsCache": {},
            "changeSummary": [],
            "significant": False,
        }
    )
    assert ok.significant is False


def test_drift_context_optional_current_stage() -> None:
    drift = DriftContext.model_validate({"currentStageNumber": 2})
    assert drift.current_stage_number == 2
    assert DriftContext().current_stage_number is None
