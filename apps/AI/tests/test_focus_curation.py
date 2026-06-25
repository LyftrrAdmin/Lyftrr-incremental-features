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
