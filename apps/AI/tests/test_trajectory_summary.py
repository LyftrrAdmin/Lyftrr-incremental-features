"""Unit + contract tests for trajectory summary projection."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app
from app.services.bff_trajectory_catalog import ProfileFields
from app.services.trajectory_summary import (
    CatalogNotFoundError,
    project_things_to_know,
    project_trajectory_summary_from_doc,
)


def _staff_doc() -> dict:
    return {
        "title": "Senior Software Engineer to Staff Engineer",
        "subtitle": "A 3-5 year deep technical leadership journey",
        "transition_type": "vertical_growth",
        "difficulty": "challenging",
        "source_attribution": ["AI-generated with expert review"],
        "total_duration_months_min": 36,
        "total_duration_months_max": 48,
        "start_role": {
            "title": "Senior Software Engineer",
            "salary_range_inr": {
                "tier_2": {"min": 1200000, "max": 2200000, "median": 1600000},
            },
        },
        "target_role": {
            "title": "Staff Engineer",
            "key_skills": [{"skill": "System Design"}],
            "growth_outlook": {"ai_automation_risk": "low"},
        },
        "stages": [
            {
                "stage_number": 1,
                "title": "Own a Domain and Build Technical Depth",
                "role_during_stage": "Senior Software Engineer",
                "duration_months": {"min": 12, "max": 18},
                "objective": "Become the recognized technical authority in one domain.",
                "milestones": [{"milestone": "Ship RFC"}, {"milestone": "Own oncall"}],
                "skills_to_acquire": [
                    {
                        "skill_name": "Distributed Systems Design",
                        "skill_category": "technical",
                        "time_investment_hours": 120,
                        "free_or_paid": "free",
                    },
                    {
                        "skill_name": "Technical Writing",
                        "skill_category": "soft",
                        "time_investment_hours": 40,
                        "free_or_paid": "paid",
                    },
                ],
                "salary_at_stage_end_inr": {
                    "tier_2": {"min": 1800000, "max": 2800000},
                },
            },
            {
                "stage_number": 2,
                "title": "Expand influence across teams",
                "role_during_stage": "Lead / Principal SWE",
                "duration_months": {"min": 12, "max": 24},
                "milestones": [{"milestone": "Cross-team design"}],
                "skills_to_acquire": [
                    {
                        "skill_name": "Cross Functional Leadership",
                        "skill_category": "soft",
                        "time_investment_hours": 60,
                        "free_or_paid": "free",
                    }
                ],
                "salary_at_stage_end_inr": {
                    "tier_2": {"min": 2800000, "max": 4000000},
                },
            },
        ],
        "not_right_for": [
            "Professionals who prefer people management",
            "Those in companies with no IC ladder beyond Senior",
        ],
        "success_factors": {
            "typical_timeline_deviation": (
                "Most engineers take 20-40% longer than the estimated timeline."
            )
        },
        "future_proofing": {
            "ai_impact_on_trajectory": {
                "impact_level": "low",
                "description": "AI coding assistants automate routine implementation.",
            }
        },
        "branching": {
            "decision_points": [
                {
                    "after_stage": 2,
                    "decision_factors": "Choose IC track or management based on energy source.",
                    "options": [
                        {"path": "Continue IC track"},
                        {"path": "Switch to Engineering Manager"},
                    ],
                }
            ]
        },
    }


def test_project_summary_populates_all_sections() -> None:
    payload = project_trajectory_summary_from_doc(
        "traj_eng_senior_swe_to_staff_engineer",
        _staff_doc(),
        ProfileFields(current_role="Senior SWE", target_role="Staff Engineer"),
    )
    assert payload["catalogTrajectoryId"] == "traj_eng_senior_swe_to_staff_engineer"
    assert payload["header"]["stageCount"] == 2
    assert payload["header"]["typicalTimelineLabel"] == "36-48 months"
    assert payload["header"]["provenance"] == "curated"

    outlook = payload["careerOutlook"]
    assert outlook["nodes"][0]["kind"] == "current"
    assert outlook["nodes"][0]["roleTitle"] == "Senior SWE"
    assert outlook["nodes"][0]["salaryLpaLabel"] == "16 LPA"
    assert outlook["nodes"][1]["kind"] == "stage"
    assert outlook["nodes"][1]["milestoneCount"] == 2
    assert "LPA" in (outlook["nodes"][1]["salaryLpaLabel"] or "")

    commitment = payload["commitment"]
    assert commitment["averageTimelineLabel"] == "36-48 months"
    assert commitment["learningInvestmentLabel"] in ("2-5K", "5-10K", "10-20K")
    assert "hrs a week" in commitment["weeklyEffortLabel"]
    assert "cohort" in commitment["successRateCaption"].lower()
    assert "82%" not in commitment["successRateLabel"]

    skills = payload["skillsYouWillBuild"]
    names = {s["name"] for s in skills}
    assert "Distributed Systems Design" in names
    assert "Cross Functional Leadership" in names

    ttk = payload["thingsToKnow"]
    assert len(ttk["bullets"]) >= 2
    assert ttk["aiImpact"]["level"] == "low"
    assert ttk["aiImpact"]["summary"] == "AI coding assistants automate routine implementation."

    assert len(payload["decisionPoints"]) == 1
    assert payload["decisionPoints"][0]["afterStage"] == 2
    assert payload["decisionPoints"][0]["badge"] == "Coming Later"


def test_ai_impact_uses_catalog_description_not_generic_copy() -> None:
    ttk = project_things_to_know(
        {
            "future_proofing": {
                "ai_impact_on_trajectory": {
                    "impact_level": "medium",
                    "description": (
                        "Finance judgment, reporting ownership, and stakeholder "
                        "trust stay human as AI automates reconciliation."
                    ),
                }
            }
        }
    )
    assert ttk["aiImpact"]["level"] == "medium"
    assert "Finance judgment" in ttk["aiImpact"]["summary"]
    assert "architecture and leadership" not in ttk["aiImpact"]["summary"].lower()


def test_ai_impact_medium_fallback_is_path_neutral() -> None:
    ttk = project_things_to_know({"future_proofing": {"ai_impact_on_trajectory": {"impact_level": "medium"}}})
    assert "architecture and leadership" not in ttk["aiImpact"]["summary"].lower()


def test_ai_impact_fallback_mentions_path_domain() -> None:
    ttk = project_things_to_know(
        {
            "title": "Fashion Designer to Head of Fashion",
            "target_role": {"title": "Head of Fashion"},
            "future_proofing": {"ai_impact_on_trajectory": {"impact_level": "medium"}},
        }
    )
    summary = ttk["aiImpact"]["summary"].lower()
    assert "architecture and leadership" not in summary
    assert "fashion" in summary or "design" in summary


def test_outlook_role_title_does_not_leak_dict() -> None:
    payload = project_trajectory_summary_from_doc(
        "traj_x",
        {
            "title": "SDE to CFO",
            "stages": [
                {
                    "stage_number": 1,
                    "title": "FinTech Product Management",
                    "role_during_stage": {
                        "title": "Product Manager (FinTech)",
                        "alternate_titles": ["Technical Product Manager (FinTech)"],
                    },
                    "milestones": [{"milestone": "Ship a finance KPI pack"}],
                }
            ],
        },
    )
    role = payload["careerOutlook"]["nodes"][1]["roleTitle"]
    assert role == "Product Manager (FinTech)"
    assert "{" not in role


def test_empty_branching_yields_empty_decision_points() -> None:
    doc = _staff_doc()
    doc["branching"] = {}
    payload = project_trajectory_summary_from_doc("traj_x", doc)
    assert payload["decisionPoints"] == []


def test_summary_route_returns_projected_payload() -> None:
    fake = project_trajectory_summary_from_doc("traj_x", _staff_doc())
    with patch(
        "app.routers.internal_trajectory.get_settings",
    ) as mock_settings, patch(
        "app.routers.internal_trajectory.build_trajectory_summary",
        new=AsyncMock(return_value=fake),
    ):
        mock_settings.return_value.lyftrr_internal_api_key = "test-key"
        client = TestClient(app)
        res = client.post(
            "/internal/trajectory/summary",
            headers={"X-Internal-Api-Key": "test-key"},
            json={
                "catalogTrajectoryId": "traj_x",
                "profile": {
                    "current_role": "Senior SWE",
                    "target_role": "Staff Engineer",
                },
            },
        )
    assert res.status_code == 200
    body = res.json()
    assert body["catalogTrajectoryId"] == "traj_x"
    assert "careerOutlook" in body
    assert "commitment" in body
    assert "skillsYouWillBuild" in body
    assert "thingsToKnow" in body


def test_summary_route_404_unknown_catalog() -> None:
    with patch(
        "app.routers.internal_trajectory.get_settings",
    ) as mock_settings, patch(
        "app.routers.internal_trajectory.build_trajectory_summary",
        new=AsyncMock(side_effect=CatalogNotFoundError("missing")),
    ):
        mock_settings.return_value.lyftrr_internal_api_key = "test-key"
        client = TestClient(app)
        res = client.post(
            "/internal/trajectory/summary",
            headers={"X-Internal-Api-Key": "test-key"},
            json={"catalogTrajectoryId": "traj_does_not_exist"},
        )
    assert res.status_code == 404
    assert res.json()["detail"] == "Catalog trajectory not found"
