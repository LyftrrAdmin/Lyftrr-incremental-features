"""Contract tests for internal baseline routes."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.baseline.schemas import BarsAnchor, BarsLadder
from app.main import app


def _headers() -> dict[str, str]:
    return {"X-Internal-Api-Key": "test-key"}


def test_generate_anchors_requires_key() -> None:
    with patch("app.routers.internal_baseline.get_settings") as mock_settings:
        mock_settings.return_value.lyftrr_internal_api_key = "test-key"
        client = TestClient(app)
        res = client.post(
            "/internal/baseline/generate-anchors",
            json={"skillKey": "python", "domainTrack": "data_science"},
        )
    assert res.status_code == 401


def test_plan_session_route() -> None:
    with patch("app.routers.internal_baseline.get_settings") as mock_settings:
        mock_settings.return_value.lyftrr_internal_api_key = "test-key"
        client = TestClient(app)
        res = client.post(
            "/internal/baseline/plan-session",
            headers=_headers(),
            json={
                "expectedSkills": [
                    {"skillKey": "python", "importance": "core"},
                    {"skillKey": "sql", "importance": "core"},
                ],
                "knownSkills": [{"skillKey": "python", "proficiency": 2, "source": "resume"}],
                "domainTrack": "data_science",
            },
        )
    assert res.status_code == 200
    body = res.json()
    assert body["plan"]["skippedCount"] == 1
    assert body["plan"]["items"][0]["skillKey"] == "sql"
    assert body["plan"]["questionnaireComplete"] is False


def test_plan_session_route_timeboxing_fields() -> None:
    with patch("app.routers.internal_baseline.get_settings") as mock_settings:
        mock_settings.return_value.lyftrr_internal_api_key = "test-key"
        client = TestClient(app)
        res = client.post(
            "/internal/baseline/plan-session",
            headers=_headers(),
            json={
                "expectedSkills": [
                    {"skillKey": "a", "importance": "core"},
                    {"skillKey": "b", "importance": "core"},
                    {"skillKey": "c", "importance": "core"},
                ],
                "knownSkills": [],
                "maxSkills": 1,
            },
        )
    assert res.status_code == 200
    plan = res.json()["plan"]
    assert plan["timeboxed"] is True
    assert plan["remainingCount"] == 2


def test_generate_anchors_mocked() -> None:
    ladder = BarsLadder(
        skill_key="python",
        skill_label="Python",
        domain_track="data_science",
        role_proficiency_target="intermediate",
        anchors=[
            BarsAnchor(level=1, statement="I can write basic scripts with pandas"),
            BarsAnchor(level=2, statement="I can build notebooks for data wrangling"),
            BarsAnchor(level=3, statement="I can productionize ML feature pipelines"),
        ],
        cached=False,
    )
    with patch("app.routers.internal_baseline.get_settings") as mock_settings:
        mock_settings.return_value.lyftrr_internal_api_key = "test-key"
        with patch(
            "app.routers.internal_baseline.generate_bars_ladder",
            new=AsyncMock(return_value=ladder),
        ):
            client = TestClient(app)
            res = client.post(
                "/internal/baseline/generate-anchors",
                headers=_headers(),
                json={
                    "skillKey": "python",
                    "domainTrack": "data_science",
                    "roleProficiencyTarget": "intermediate",
                },
            )
    assert res.status_code == 200
    body = res.json()["ladder"]
    assert len(body["anchors"]) == 3
    assert body["roleProficiencyTarget"] == "intermediate"


def test_generate_anchors_rephrase_flag() -> None:
    ladder = BarsLadder(
        skill_key="python",
        skill_label="Python",
        domain_track="data_science",
        anchors=[
            BarsAnchor(level=1, statement="I can write basic scripts with pandas"),
            BarsAnchor(level=2, statement="I can build notebooks for data wrangling tasks"),
            BarsAnchor(level=3, statement="I can productionize ML feature pipelines end to end"),
        ],
        rephrased=True,
    )
    with patch("app.routers.internal_baseline.get_settings") as mock_settings:
        mock_settings.return_value.lyftrr_internal_api_key = "test-key"
        with patch(
            "app.routers.internal_baseline.generate_bars_ladder",
            new=AsyncMock(return_value=ladder),
        ):
            with patch(
                "app.routers.internal_baseline.rephrase_bars_ladder",
                new=AsyncMock(return_value=ladder),
            ) as mock_rephrase:
                client = TestClient(app)
                res = client.post(
                    "/internal/baseline/generate-anchors",
                    headers=_headers(),
                    json={"skillKey": "python", "rephrase": True},
                )
    assert res.status_code == 200
    mock_rephrase.assert_awaited_once()


def test_score_answer_route() -> None:
    with patch("app.routers.internal_baseline.get_settings") as mock_settings:
        mock_settings.return_value.lyftrr_internal_api_key = "test-key"
        client = TestClient(app)
        res = client.post(
            "/internal/baseline/score-answer",
            headers=_headers(),
            json={"skillKey": "python", "chosenAnchorLevel": 2},
        )
    assert res.status_code == 200
    body = res.json()
    assert body["proficiency"] == 2
    assert body["upsert"]["skillKey"] == "python"
    assert body["upsert"]["proficiency"] == 2
