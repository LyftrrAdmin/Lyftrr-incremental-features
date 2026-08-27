"""Tests for deterministic focus action curation."""

from __future__ import annotations

from unittest.mock import patch

import pytest

from app.internal_trajectory_schemas import FOCUS_ACTION_COUNT, PaceContext
from app.services.bff_trajectory_catalog import (
    apply_deterministic_refinement,
    map_catalog_document_to_milestones_payload,
    refine_trajectory_milestones,
)
from app.services.trajectory_focus_curation import curate_focus_actions
from tests.conftest import make_profile


def _sample_stages() -> list[dict]:
    return [
        {
            "number": 1,
            "name": "Foundation",
            "timelineLabel": "6m",
            "milestones": [
                {
                    "sortOrder": 1,
                    "name": "Done milestone",
                    "status": "done",
                    "recommendedActions": ["Archive learnings"],
                },
                {
                    "sortOrder": 2,
                    "name": "In progress milestone",
                    "status": "in_progress",
                    "recommendedActions": ["Finish stakeholder review"],
                },
            ],
            "skills": [{"name": "Python"}],
        },
        {
            "number": 2,
            "name": "Growth",
            "timelineLabel": "6m",
            "milestones": [
                {
                    "sortOrder": 1,
                    "name": "Next stage milestone",
                    "status": "not_started",
                    "recommendedActions": ["Draft growth plan"],
                }
            ],
            "skills": [{"name": "Leadership"}],
        },
    ]


def test_curate_focus_actions_returns_exactly_three() -> None:
    actions = curate_focus_actions(_sample_stages(), profile=make_profile())
    assert len(actions) == FOCUS_ACTION_COUNT
    for item in actions:
        assert item["action"]
        assert item["stageName"]
        assert item["stageNumber"] >= 1


def test_curate_focus_actions_prefers_in_progress_milestone() -> None:
    pace = PaceContext(currentStageNumber=1, trajectoryProgressPct=10.0)
    actions = curate_focus_actions(
        _sample_stages(),
        profile=make_profile(),
        pace=pace,
    )
    assert actions[0]["action"] == "Finish stakeholder review"


def test_curate_focus_actions_thin_data_fallback() -> None:
    actions = curate_focus_actions(
        [{"number": 1, "name": "Empty", "milestones": [], "skills": []}],
        profile=make_profile(target_role="Staff Engineer"),
    )
    assert len(actions) == FOCUS_ACTION_COUNT
    assert all(item["action"] for item in actions)


def test_curate_focus_actions_dedupes_repeated_actions() -> None:
    stages = [
        {
            "number": 1,
            "name": "Foundation",
            "milestones": [
                {
                    "name": "Same action source",
                    "recommendedActions": ["Do the thing"],
                },
                {
                    "name": "Duplicate",
                    "recommendedActions": ["Do the thing"],
                },
            ],
            "skills": [],
        }
    ]
    actions = curate_focus_actions(stages, profile=make_profile())
    normalized = [a["action"].lower() for a in actions]
    assert len(normalized) == len(set(normalized))


def test_map_catalog_milestones_are_unique_and_outlook_is_filled() -> None:
    doc = {
        "total_duration_months_min": 24,
        "total_duration_months_max": 36,
        "stages": [
            {
                "stage_number": 1,
                "title": "Own a domain",
                "role_during_stage": "Senior Software Engineer",
                "duration_months": {"min": 8, "max": 12},
                "milestones": [
                    {"milestone": "Ship RFC", "evidence": "Merged RFC reviewed by staff+"},
                    {
                        "milestone": "Own oncall",
                        "evidence": "Primary oncall for a quarter with a written runbook",
                    },
                ],
                "skills_to_acquire": [
                    {
                        "skill_name": "System Design",
                        "how_to_acquire": "Design two production services and present the tradeoffs",
                    },
                    {
                        "skill_name": "Incident Response",
                        "how_to_acquire": "Lead a sev-2 retro with a measurable follow-up",
                    },
                ],
            },
            {
                "stage_number": 2,
                "title": "Lead across teams",
                "role_during_stage": "Staff Engineer",
                "milestones": [{"milestone": "Cross-team design"}],
                "skills_to_acquire": [{"skill_name": "Technical Writing"}],
            },
        ],
    }
    payload = map_catalog_document_to_milestones_payload(doc, make_profile())
    actions = [
        tuple(m.get("recommendedActions") or [])
        for st in payload["stages"]
        for m in st["milestones"]
    ]
    assert len(actions) == 3
    assert actions[0] != actions[1]
    assert "6-18 months" not in {st["timelineLabel"] for st in payload["stages"]}
    assert payload["stages"][0]["timelineLabel"] == "8-12 months"
    year_rows = payload["detailsCache"]["yearByYear"]
    assert len(year_rows) == 2
    assert year_rows[0]["label"]
    assert year_rows[0]["salaryLpa"] == "—"
    assert year_rows[1]["salaryLpa"] == "—"


def test_map_catalog_skill_progress_covers_all_skills_to_acquire() -> None:
    skill_names = [f"Skill {i:02d}" for i in range(1, 20)]
    doc = {
        "stages": [
            {
                "stage_number": 1,
                "title": "Build breadth",
                "role_during_stage": "Senior Engineer",
                "milestones": [{"milestone": "Ship a portfolio"}],
                "skills_to_acquire": [
                    {"skill_name": name} for name in skill_names
                ],
            }
        ],
    }
    payload = map_catalog_document_to_milestones_payload(doc, make_profile())
    progress = payload["detailsCache"]["skillProgress"]
    assert [row["skill"] for row in progress] == skill_names
    assert all("acquiredPct" in row for row in progress)
    assert len(payload["stages"][0]["skills"]) == 19


def test_map_catalog_document_uses_focus_curation() -> None:
    doc = {
        "stages": [
            {
                "stage_number": 1,
                "title": "Stage One",
                "milestones": [{"milestone": "Ship RFC"}],
                "skills_to_acquire": [{"skill_name": "System Design", "skill_key": "system_design"}],
            }
        ],
        "target_role": {"key_skills": [{"skill": "System Design"}]},
    }
    payload = map_catalog_document_to_milestones_payload(doc, make_profile())
    tw = payload["detailsCache"]["thisWeekActions"]
    assert len(tw) == FOCUS_ACTION_COUNT


def test_map_catalog_skill_gaps_use_catalog_keys() -> None:
    doc = {
        "stages": [
            {
                "stage_number": 1,
                "title": "Stage One",
                "milestones": [{"milestone": "Ship RFC"}],
            }
        ],
        "target_role": {
            "key_skills": [
                {"skill": "Python", "skill_key": "python", "proficiency_level": "advanced"},
                {"skill": "System Design", "skill_key": "system_design"},
            ]
        },
    }
    profile_with_python = make_profile(skills=("python",))
    payload = map_catalog_document_to_milestones_payload(doc, profile_with_python)
    gaps = payload["detailsCache"]["skillGaps"]
    names = [g["name"] for g in gaps]
    assert "Python" not in names
    assert "System Design" in names

    profile_with_label = make_profile(skills=("Python",))
    payload_label = map_catalog_document_to_milestones_payload(doc, profile_with_label)
    names_label = [g["name"] for g in payload_label["detailsCache"]["skillGaps"]]
    assert "Python" not in names_label


@pytest.mark.asyncio
async def test_refine_recurates_exactly_three_focus_actions() -> None:
    current = {
        "stages": _sample_stages(),
        "detailsCache": {},
    }
    with patch("app.services.trajectory_refinement._llm_available", return_value=False):
        out = await refine_trajectory_milestones(
            make_profile(),
            {"freeTextRequest": "Focus on leadership"},
            current,
        )
    tw = out["detailsCache"]["thisWeekActions"]
    assert len(tw) == FOCUS_ACTION_COUNT


def test_deterministic_refinement_still_defers_focus_to_enrichment() -> None:
    current = {
        "stages": _sample_stages(),
        "detailsCache": {},
    }
    out = apply_deterministic_refinement({"stageOrder": ["Growth", "Foundation"]}, current)
    assert "thisWeekActions" not in (out.get("detailsCache") or {})
