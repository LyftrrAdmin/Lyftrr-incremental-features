import pytest
from unittest.mock import AsyncMock, patch

from app.services.bff_trajectory_catalog import (
    ProfileFields,
    apply_deterministic_refinement,
    refine_trajectory_milestones,
)
from tests.conftest import make_profile


@pytest.mark.asyncio
async def test_refine_reorders_stages_by_stage_order() -> None:
    current = {
        "stages": [
            {
                "number": 1,
                "name": "Growth",
                "timelineLabel": "6m",
                "milestones": [{"sortOrder": 1, "name": "M1"}],
                "skills": [{"name": "Python"}],
            },
            {
                "number": 2,
                "name": "Foundation",
                "timelineLabel": "6m",
                "milestones": [{"sortOrder": 1, "name": "M2"}],
                "skills": [{"name": "Communication"}],
            },
        ],
        "detailsCache": {},
    }
    out = await refine_trajectory_milestones(
        make_profile(),
        {"stageOrder": ["Foundation", "Growth"]},
        current,
    )
    assert [s["name"] for s in out["stages"]] == ["Foundation", "Growth"]


@pytest.mark.asyncio
async def test_refine_free_text_adds_this_week_action() -> None:
    current = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "timelineLabel": "6m",
                "milestones": [{"sortOrder": 1, "name": "Existing milestone"}],
                "skills": [{"name": "Python"}],
            },
        ],
        "detailsCache": {},
    }
    out = await refine_trajectory_milestones(
        make_profile(),
        {"freeTextRequest": "Focus on leadership"},
        current,
    )
    tw = out["detailsCache"].get("thisWeekActions") or []
    assert len(tw) == 3
    action_text = " ".join(item["action"].lower() for item in tw)
    milestone_names = " ".join(
        m["name"].lower() for s in out["stages"] for m in s.get("milestones", [])
    )
    assert "leadership" in action_text or "leadership" in milestone_names


@pytest.mark.asyncio
async def test_refine_free_text_updates_trajectory_milestones_and_skills() -> None:
    current = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "timelineLabel": "6m",
                "milestones": [{"sortOrder": 1, "name": "Existing milestone"}],
                "skills": [{"name": "Python"}],
            },
        ],
        "detailsCache": {"skillGaps": []},
    }
    out = await refine_trajectory_milestones(
        make_profile(skills=("Python",)),
        {"freeTextRequest": "Focus on leadership and stakeholder communication"},
        current,
    )
    stage = out["stages"][0]
    milestone_names = [m["name"] for m in stage["milestones"]]
    skill_names = [s["name"] for s in stage["skills"]]
    assert any("leadership" in n.lower() or "focus" in n.lower() for n in milestone_names)
    assert any("leadership" in n.lower() for n in skill_names)
    gaps = out["detailsCache"].get("skillGaps") or []
    assert any(g.get("name") == "Leadership" for g in gaps)


@pytest.mark.asyncio
async def test_refine_new_stage_gets_milestones_and_skills() -> None:
    current = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "timelineLabel": "6m",
                "milestones": [{"sortOrder": 1, "name": "M1"}],
                "skills": [{"name": "Python"}],
            },
            {
                "number": 2,
                "name": "Leadership Ramp",
                "timelineLabel": "",
                "milestones": [],
                "skills": [],
            },
        ],
        "detailsCache": {},
    }
    out = await refine_trajectory_milestones(
        make_profile(target_role="Engineering Manager"),
        {"stageOrder": ["Foundation", "Leadership Ramp"]},
        current,
    )
    new_stage = next(s for s in out["stages"] if s["name"] == "Leadership Ramp")
    assert len(new_stage["milestones"]) >= 2
    assert len(new_stage["skills"]) >= 2


def test_deterministic_refinement_does_not_add_free_text_action() -> None:
    current = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "timelineLabel": "6m",
                "milestones": [],
                "skills": [],
            },
        ],
        "detailsCache": {},
    }
    out = apply_deterministic_refinement(
        {"freeTextRequest": "Focus on leadership"},
        current,
    )
    assert not out["detailsCache"].get("thisWeekActions")


@pytest.mark.asyncio
async def test_refine_uses_llm_enrichment_when_available() -> None:
    llm_json = """
    {
      "newStageContent": [
        {
          "stageName": "Leadership Ramp",
          "milestones": [
            {
              "name": "Run weekly team sync",
              "description": "Establish a recurring team forum.",
              "rationale": "Builds management rhythm.",
              "recommendedActions": ["Schedule sync"],
              "careerValueInr": 500000
            }
          ],
          "skills": [{ "name": "Team Leadership" }]
        }
      ],
      "freeTextUpdates": {}
    }
    """
    current = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "timelineLabel": "6m",
                "milestones": [{"sortOrder": 1, "name": "M1"}],
                "skills": [{"name": "Python"}],
            },
            {
                "number": 2,
                "name": "Leadership Ramp",
                "timelineLabel": "",
                "milestones": [],
                "skills": [],
            },
        ],
        "detailsCache": {},
    }
    with patch(
        "app.services.trajectory_refinement._llm_available",
        return_value=True,
    ), patch(
        "app.services.trajectory_refinement.get_chat_provider",
    ) as mock_chat:
        mock_chat.return_value.complete = AsyncMock(return_value=llm_json)
        out = await refine_trajectory_milestones(
            make_profile(target_role="Engineering Manager"),
            {"stageOrder": ["Foundation", "Leadership Ramp"]},
            current,
        )

    new_stage = next(s for s in out["stages"] if s["name"] == "Leadership Ramp")
    assert new_stage["milestones"][0]["name"] == "Run weekly team sync"
    assert new_stage["skills"][0]["name"] == "Team Leadership"
    assert "changeSummary" in out
    assert "significant" in out


@pytest.mark.asyncio
async def test_refine_returns_change_summary_when_skill_gaps_differ() -> None:
    current = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "timelineLabel": "6m",
                "milestones": [{"sortOrder": 1, "name": "Existing"}],
                "skills": [{"name": "Python"}],
            },
        ],
        "detailsCache": {"skillGaps": []},
    }
    out = await refine_trajectory_milestones(
        make_profile(),
        {"freeTextRequest": "Add cloud skills and AWS gap"},
        current,
    )
    assert isinstance(out.get("changeSummary"), list)
    assert isinstance(out.get("significant"), bool)
