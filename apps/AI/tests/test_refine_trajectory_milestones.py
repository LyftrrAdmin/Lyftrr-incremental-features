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


def test_deterministic_refinement_splits_timeline_per_stage_not_total() -> None:
    """Regression test for a bug where every stage's timelineLabel was set to
    the exact same string -- built from a `per` value computed once OUTSIDE
    the stage loop, with the trajectory-level total baked directly into the
    text ("~{per} mo blocks (~{months} mo total)"). Every stage displayed
    the same total-months figure, so users saw one identical time on every
    stage that read as the trajectory's overall total rather than that
    stage's own share of it. Each stage must get its own distinct months
    figure (equal shares here, remainder spread across the first stages) and
    the label must never re-embed the trajectory-level total."""
    current = {
        "stages": [
            {"number": 1, "name": "Foundation", "timelineLabel": "old", "milestones": [], "skills": []},
            {"number": 2, "name": "Growth", "timelineLabel": "old", "milestones": [], "skills": []},
            {"number": 3, "name": "Mastery", "timelineLabel": "old", "milestones": [], "skills": []},
            {"number": 4, "name": "Leadership", "timelineLabel": "old", "milestones": [], "skills": []},
        ],
        "detailsCache": {},
    }
    out = apply_deterministic_refinement({"timelineMonths": 24}, current)
    labels = [s["timelineLabel"] for s in out["stages"]]

    # Every stage must show its OWN per-stage months, not the 24-month total.
    for label in labels:
        assert "24" not in label, f"stage label {label!r} leaked the trajectory total"

    # With 24 months split evenly across 4 stages, each gets 6 -- and they
    # must sum back to the original total.
    assert labels == ["6 months", "6 months", "6 months", "6 months"]


def test_deterministic_refinement_distributes_remainder_across_stages() -> None:
    """25 months across 4 stages doesn't divide evenly -- the remainder must
    be spread across stages (not silently truncated/dropped, and not piled
    onto a single stage) so the per-stage figures still sum to the total."""
    current = {
        "stages": [
            {"number": 1, "name": "A", "timelineLabel": "old", "milestones": [], "skills": []},
            {"number": 2, "name": "B", "timelineLabel": "old", "milestones": [], "skills": []},
            {"number": 3, "name": "C", "timelineLabel": "old", "milestones": [], "skills": []},
            {"number": 4, "name": "D", "timelineLabel": "old", "milestones": [], "skills": []},
        ],
        "detailsCache": {},
    }
    out = apply_deterministic_refinement({"timelineMonths": 25}, current)
    months = [int(s["timelineLabel"].split()[0]) for s in out["stages"]]
    assert sum(months) == 25
    assert months == [7, 6, 6, 6]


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


# ---------------------------------------------------------------------------
# T1 - the model's own actions and career value must survive normalisation.
#
# Before this, `_normalize_milestone` parsed `recommendedActions` and
# `careerValueInr` out of the LLM response and then dropped both on the floor,
# so every Riser-added stage rendered the same two placeholder strings. That is
# the defect captured in my_docs/edit-roadmap/imagerrors/T1 and T9.
# ---------------------------------------------------------------------------


def test_normalize_milestone_preserves_llm_actions_and_value() -> None:
    from app.services.trajectory_refinement import _normalize_milestone

    out = _normalize_milestone(
        {
            "name": "Ship a retrieval eval harness",
            "description": "Stand up an offline harness that scores retrieval.",
            "rationale": "Measured retrieval is the precondition for tuning it.",
            "recommendedActions": ["Ship a retrieval eval harness"],
            "careerValueInr": 900000,
        },
        1,
    )

    assert out["recommendedActions"] == ["Ship a retrieval eval harness"]
    assert out["careerValueInr"] == 900_000


def test_normalize_milestone_falls_back_when_llm_gave_nothing() -> None:
    from app.services.trajectory_refinement import _normalize_milestone

    out = _normalize_milestone({"name": "Some milestone"}, 2)

    assert out["recommendedActions"] == [
        "Discuss progress with your manager",
        "Block focus time weekly",
    ]
    assert out["careerValueInr"] == 400_000


def test_fallback_stage_content_still_uses_placeholders() -> None:
    """The three genuine-fallback callers must be bit-identical to before."""
    from app.services.trajectory_refinement import _fallback_new_stage_content

    milestones, _skills = _fallback_new_stage_content("Vibe coding", 3, make_profile())

    assert all(
        m["recommendedActions"]
        == ["Discuss progress with your manager", "Block focus time weekly"]
        and m["careerValueInr"] == 400_000
        for m in milestones
    )
