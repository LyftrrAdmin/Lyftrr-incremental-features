"""Contract tests for internal generate-paths route."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app
from app.services.bff_trajectory_catalog import ProfileFields


def test_generate_paths_returns_paths_with_catalog_ids() -> None:
    fake_paths = [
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
    ]

    with patch(
        "app.routers.internal_trajectory.get_settings",
    ) as mock_settings, patch(
        "app.routers.internal_trajectory.generate_path_cards_for_profile",
        new=AsyncMock(return_value=fake_paths),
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
                }
            },
        )

    assert res.status_code == 200
    body = res.json()
    assert "paths" in body
    assert len(body["paths"]) == 1
    assert body["paths"][0]["catalogTrajectoryId"] == "traj_eng_swe_to_product_manager"
