"""Contract tests for internal generate-paths route."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app


def test_generate_paths_returns_paths_and_reality_check() -> None:
    fake_payload = {
        "paths": [
            {
                "pathName": "Software Engineer to Product Manager",
                "matchScorePct": 85,
                "isBestMatch": True,
                "roiIndicator": "2.0x",
                "salaryLpa": "20-30",
                "timelineLabel": "2-3 years",
                "skillGapCount": 3,
                "effortLevel": "medium",
                "whyThisPath": "Example path",
                "isSelected": False,
                "catalogTrajectoryId": "traj_eng_swe_to_product_manager",
            }
        ],
        "realityCheck": {
            "aspirationRealismScore": 72,
            "requiresRealityCheck": False,
            "edgeScenario": None,
            "headline": "Your goal looks grounded — here's the data",
            "goalSummary": "Software Engineer → System Architect in 3 years",
            "selectedTimelineLabel": "3 years",
            "typicalTimelineLabel": "2-4 years",
            "typicalTimelineCaption": "for the transition among comparable profiles",
            "achievedInTimelinePctLabel": "40-60%",
            "achievedInTimelineCaption": "grounded estimate from comparable catalog timelines",
            "realisticNearestStep": "Senior Software Engineer",
            "realisticNearestStepCaption": "achievable in 2-3 years from your current level",
            "suggestedNearTermTargets": [
                {
                    "title": "Senior Software Engineer",
                    "timelineLabel": "2-3 years",
                    "catalogTrajectoryId": "traj_eng_swe_to_product_manager",
                    "rationale": "Closest grounded step within your stated timeline",
                }
            ],
            "signals": {
                "levelDistance": 1,
                "movement": "vertical",
                "statedTimelineMonths": 36,
                "catalogTypicalMonthsMin": 24,
                "catalogTypicalMonthsMax": 48,
                "domainSwitch": False,
            },
        },
    }

    with patch(
        "app.routers.internal_trajectory.get_settings",
    ) as mock_settings, patch(
        "app.routers.internal_trajectory.generate_paths_payload_for_profile",
        new=AsyncMock(return_value=fake_payload),
    ):
        mock_settings.return_value.lyftrr_internal_api_key = "test-key"
        client = TestClient(app)
        res = client.post(
            "/internal/trajectory/generate-paths",
            headers={"X-Internal-Api-Key": "test-key"},
            json={
                "profile": {
                    "current_role": "Software Engineer",
                    "target_role": "System Architect",
                    "years_experience": 5,
                    "skills": ["python"],
                    "industry": "Technology",
                    "target_timeline": "3 years",
                }
            },
        )

    assert res.status_code == 200
    body = res.json()
    assert "paths" in body
    assert len(body["paths"]) == 1
    assert body["paths"][0]["catalogTrajectoryId"] == "traj_eng_swe_to_product_manager"
    assert "realityCheck" in body
    rc = body["realityCheck"]
    assert rc["aspirationRealismScore"] == 72
    assert rc["requiresRealityCheck"] is False
    assert rc["signals"]["movement"] == "vertical"
    assert len(rc["suggestedNearTermTargets"]) == 1
