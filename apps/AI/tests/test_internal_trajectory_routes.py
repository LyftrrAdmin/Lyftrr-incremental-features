"""Contract tests for new internal trajectory routes."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app


def _headers() -> dict[str, str]:
    return {"X-Internal-Api-Key": "test-key"}


def _profile() -> dict:
    return {
        "current_role": "Software Engineer",
        "target_role": "Staff Engineer",
        "years_experience": 5,
        "skills": ["Python"],
        "industry": "Technology",
    }


def test_curate_focus_route_requires_key() -> None:
    with patch("app.routers.internal_trajectory.get_settings") as mock_settings:
        mock_settings.return_value.lyftrr_internal_api_key = "test-key"
        client = TestClient(app)
        res = client.post(
            "/internal/trajectory/curate-focus",
            json={"profile": _profile(), "stages": []},
        )
    assert res.status_code == 401


def test_curate_focus_route_returns_three_actions() -> None:
    with patch("app.routers.internal_trajectory.get_settings") as mock_settings:
        mock_settings.return_value.lyftrr_internal_api_key = "test-key"
        client = TestClient(app)
        res = client.post(
            "/internal/trajectory/curate-focus",
            headers=_headers(),
            json={
                "profile": _profile(),
                "stages": [
                    {
                        "number": 1,
                        "name": "Foundation",
                        "milestones": [
                            {
                                "name": "Ship RFC",
                                "recommendedActions": ["Write RFC"],
                            }
                        ],
                        "skills": [],
                    }
                ],
            },
        )
    assert res.status_code == 200
    body = res.json()
    assert len(body["thisWeekActions"]) == 3


def test_scoped_recalc_route_returns_stage_patch() -> None:
    with patch("app.routers.internal_trajectory.get_settings") as mock_settings:
        mock_settings.return_value.lyftrr_internal_api_key = "test-key"
        client = TestClient(app)
        res = client.post(
            "/internal/trajectory/scoped-recalc",
            headers=_headers(),
            json={
                "profile": _profile(),
                "scope": {"stageNumber": 1},
                "trigger": "milestone_done",
                "currentTrajectory": {
                    "stages": [
                        {
                            "number": 1,
                            "name": "Foundation",
                            "timelineLabel": "6m",
                            "milestones": [{"name": "M1"}],
                            "skills": [{"name": "Python"}],
                        }
                    ],
                    "detailsCache": {},
                },
            },
        )
    assert res.status_code == 200
    body = res.json()
    assert body["stage"]["name"] == "Foundation"
    assert "detailsCachePatch" in body


def test_drift_regen_route_returns_full_payload() -> None:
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
        "detailsCache": {
            "thisWeekActions": [
                {"action": "A", "stageName": "Foundation", "stageNumber": 1},
                {"action": "B", "stageName": "Foundation", "stageNumber": 1},
                {"action": "C", "stageName": "Foundation", "stageNumber": 1},
            ]
        },
    }
    with patch("app.routers.internal_trajectory.get_settings") as mock_settings, patch(
        "app.routers.internal_trajectory.drift_regen_trajectory",
        new=AsyncMock(return_value=fake_payload),
    ):
        mock_settings.return_value.lyftrr_internal_api_key = "test-key"
        client = TestClient(app)
        res = client.post(
            "/internal/trajectory/drift-regen",
            headers=_headers(),
            json={
                "catalogTrajectoryId": "traj_test",
                "profile": _profile(),
                "driftContext": {
                    "sessionsSinceLastRun": 1,
                    "milestonesCompleted": ["M1"],
                },
                "currentTrajectory": fake_payload,
            },
        )
    assert res.status_code == 200
    body = res.json()
    assert len(body["stages"]) == 1
    assert len(body["detailsCache"]["thisWeekActions"]) == 3
