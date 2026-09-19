"""Tests for milestone skill derivation and activity tagging."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.derivation.activity_tagging import tag_activities_with_skills
from app.derivation.fallbacks import fallback_milestone_skills, fallback_tagged_activities
from app.derivation.pipeline import enrich_milestones_payload, milestone_id
from pydantic import ValidationError

from app.derivation.schemas import (
    ActionDetail,
    MilestoneDerivation,
    MilestoneSkillOutcome,
    TaggedActivity,
)
from app.derivation.validation import validate_milestone_skills, validate_tagged_activities


def test_validate_milestone_skills_rejects_unknown_keys() -> None:
    raw = [{"skillKey": "not_a_real_skill", "proficiencyTarget": "entry"}]
    assert validate_milestone_skills(raw, allowed_keys={"python"}) == []


def test_validate_milestone_skills_accepts_taxonomy_keys() -> None:
    raw = [{"skillKey": "python", "proficiencyTarget": "intermediate"}]
    out = validate_milestone_skills(raw, allowed_keys={"python", "sql"})
    assert len(out) == 1
    assert out[0].skill_key == "python"
    assert out[0].proficiency_target == "intermediate"


def test_fallback_milestone_skills_from_stage() -> None:
    stage = {
        "skills_to_acquire": [
            {"skill_name": "Python", "skill_key": "python", "proficiency_level": "advanced"},
            {"skill_name": "SQL", "skill_key": "sql"},
        ]
    }
    skills = fallback_milestone_skills(stage)
    assert [s.skill_key for s in skills] == ["python", "sql"]
    assert skills[0].proficiency_target == "advanced"


def test_fallback_tagged_activities_uses_first_skill() -> None:
    skills = [
        MilestoneSkillOutcome(skill_key="python", proficiency_target="entry"),
        MilestoneSkillOutcome(skill_key="sql", proficiency_target="intermediate"),
    ]
    tagged = fallback_tagged_activities(["Read docs", "Build script"], skills)
    assert len(tagged) == 2
    assert all(t.skill_key == "python" for t in tagged)
    assert all(t.needs_review for t in tagged)


def test_validate_tagged_activities_flags_invalid_key() -> None:
    raw = [{"action": "Practice", "skillKey": "invalid", "confident": True}]
    out = validate_tagged_activities(
        raw,
        allowed_keys={"python"},
        action_texts=["Practice"],
    )
    assert len(out) == 1
    assert out[0].skill_key == "python"
    assert out[0].needs_review is True


@pytest.mark.asyncio
async def test_tag_activities_mock_provider_uses_fallback() -> None:
    skills = [MilestoneSkillOutcome(skill_key="python", proficiency_target="entry")]
    with patch("app.derivation.activity_tagging.get_settings") as mock_settings:
        mock_settings.return_value.llm_chat_provider = "mock"
        tagged, ok = await tag_activities_with_skills(["Write unit tests"], skills)
    assert ok is False
    assert len(tagged) == 1
    assert tagged[0].skill_key == "python"
    assert tagged[0].needs_review is True


@pytest.mark.asyncio
async def test_enrich_milestones_payload_adds_skills_and_tags() -> None:
    payload = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "milestones": [
                    {
                        "sortOrder": 1,
                        "name": "Ship RFC",
                        "description": "Draft and review architecture RFC",
                        "recommendedActions": ["Draft RFC", "Review with peers"],
                    }
                ],
                "skills": [{"name": "System Design"}],
            }
        ],
        "detailsCache": {},
    }
    catalog_doc = {
        "stages": [
            {
                "stage_number": 1,
                "title": "Foundation",
                "skills_to_acquire": [
                    {"skill_name": "System Design", "skill_key": "system_design"},
                    {"skill_name": "Python", "skill_key": "python"},
                ],
            }
        ]
    }
    with patch("app.derivation.pipeline.get_settings") as mock_settings:
        mock_settings.return_value.trajectory_derivation_enabled = True
        mock_settings.return_value.derivation_taxonomy_version = "v1"
        mock_settings.return_value.llm_chat_provider = "mock"
        mock_settings.return_value.trajectory_detailed_stage_count = 2
        with patch(
            "app.derivation.pipeline.get_cached_derivation",
            new=AsyncMock(return_value=None),
        ):
            with patch(
                "app.derivation.pipeline.set_cached_derivation",
                new=AsyncMock(),
            ):
                enriched = await enrich_milestones_payload(
                    payload,
                    catalog_trajectory_id="traj-1",
                    catalog_doc=catalog_doc,
                )
    milestone = enriched["stages"][0]["milestones"][0]
    assert milestone["milestoneId"] == milestone_id(1, 1)
    assert milestone["skillsToDevelop"]
    assert milestone["taggedActivities"]
    assert len(milestone["recommendedActions"]) == 2
    assert all("skillKey" in item for item in milestone["taggedActivities"])


@pytest.mark.asyncio
async def test_enrich_uses_cache_on_hit() -> None:
    from app.derivation.schemas import MilestoneDerivation, TaggedActivity

    cached = MilestoneDerivation(
        milestone_id="s1-m1",
        source_hash="abc",
        skills_to_develop=[
            MilestoneSkillOutcome(skill_key="python", proficiency_target="intermediate")
        ],
        tagged_activities=[
            TaggedActivity(action="Study", skill_key="python", needs_review=False)
        ],
        derivation_status="derived",
    )
    payload = {
        "stages": [
            {
                "number": 1,
                "name": "Foundation",
                "milestones": [
                    {
                        "sortOrder": 1,
                        "name": "Learn",
                        "description": "Learn python",
                        "recommendedActions": ["Study"],
                    }
                ],
                "skills": [],
            }
        ],
        "detailsCache": {},
    }
    with patch("app.derivation.pipeline.get_settings") as mock_settings:
        mock_settings.return_value.trajectory_derivation_enabled = True
        mock_settings.return_value.derivation_taxonomy_version = "v1"
        mock_settings.return_value.trajectory_detailed_stage_count = 2
        with patch(
            "app.derivation.pipeline.get_cached_derivation",
            new=AsyncMock(return_value=cached),
        ):
            enriched = await enrich_milestones_payload(
                payload,
                catalog_trajectory_id="traj-1",
                catalog_doc={"stages": []},
            )
    milestone = enriched["stages"][0]["milestones"][0]
    assert milestone["derivationStatus"] == "cached"
    assert milestone["skillsToDevelop"][0]["skillKey"] == "python"


def test_tagged_activity_parses_a_legacy_payload_without_details_or_gain() -> None:
    """A MilestoneDerivation cached before the action-row work must still load.

    Both new fields are optional with defaults precisely so that an existing
    Redis entry does not have to be flushed. This asserts it rather than
    trusting it.
    """
    legacy = MilestoneDerivation.model_validate(
        {
            "milestoneId": "s1-m1",
            "sourceHash": "abc123",
            "skillsToDevelop": [{"skillKey": "python"}],
            "taggedActivities": [{"action": "Publish the report", "skillKey": "python"}],
            "derivationStatus": "cached",
        }
    )
    activity = legacy.tagged_activities[0]
    assert activity.details == []
    assert activity.gain is None


def test_tagged_activity_carries_details_and_gain_round_trip() -> None:
    activity = TaggedActivity.model_validate(
        {
            "action": "Publish the performance test report",
            "skillKey": "python",
            "details": [{"text": "Ranked list of findings"}, {"text": "Before metrics"}],
            "gain": "Written proof a reviewer can check",
        }
    )
    assert [d.text for d in activity.details] == [
        "Ranked list of findings",
        "Before metrics",
    ]
    dumped = activity.model_dump(by_alias=True)
    assert dumped["details"] == [
        {"text": "Ranked list of findings"},
        {"text": "Before metrics"},
    ]
    assert dumped["gain"] == "Written proof a reviewer can check"


def test_tagged_activity_rejects_more_than_four_details() -> None:
    with pytest.raises(ValidationError):
        TaggedActivity.model_validate(
            {
                "action": "Publish the report",
                "skillKey": "python",
                "details": [{"text": f"Detail {i}"} for i in range(5)],
            }
        )


def test_action_detail_enforces_its_length_bounds() -> None:
    with pytest.raises(ValidationError):
        ActionDetail.model_validate({"text": "no"})
    with pytest.raises(ValidationError):
        ActionDetail.model_validate({"text": "x" * 121})


@pytest.mark.asyncio
async def test_authoring_flag_off_behaves_exactly_as_the_deterministic_split() -> None:
    """Off must mean "as after the deterministic split", not "as before it".

    That is what makes the flag a safe rollback at any time: turning it off
    returns the previous phase's behaviour rather than the two-row defect.
    """
    from app.derivation import pipeline as pipeline_mod

    stage = {
        "stage_number": 1,
        "title": "Foundation",
        "objective": "Own performance for one module",
        "milestones": [
            {
                "milestone": "Implement performance tests",
                "evidence": "Performance test reports, identified issues",
            }
        ],
        "skills_to_acquire": [
            {"skill_name": "Python", "skill_key": "python", "how_to_acquire": "Build a harness"}
        ],
    }

    class _Settings:
        trajectory_derivation_enabled = True
        derivation_taxonomy_version = "v1"
        derivation_cache_ttl_seconds = 3600
        llm_chat_provider = "mock"
        trajectory_action_authoring_enabled = False

    settings = _Settings()
    rows, description = await pipeline_mod._authored_rows(
        settings=settings,
        catalog_stage=stage,
        catalog_milestone=stage["milestones"][0],
        skills=[MilestoneSkillOutcome(skill_key="python", proficiency_target="entry")],
        sort_order=1,
    )
    assert rows == []
    assert description == ""

    # Flag on, mock provider: the fallback rows appear, all flagged for review.
    settings.trajectory_action_authoring_enabled = True
    rows_on, _ = await pipeline_mod._authored_rows(
        settings=settings,
        catalog_stage=stage,
        catalog_milestone=stage["milestones"][0],
        skills=[MilestoneSkillOutcome(skill_key="python", proficiency_target="entry")],
        sort_order=1,
    )
    assert len(rows_on) >= 2
    assert all(r.needs_review for r in rows_on)


def test_authored_description_replaces_the_projected_one_but_never_with_empty() -> None:
    from app.derivation.pipeline import _apply_derivation_to_milestone

    milestone = {"description": "Typical horizon: 6 months"}
    _apply_derivation_to_milestone(
        milestone,
        MilestoneDerivation(
            milestone_id="s1-m1",
            source_hash="h",
            authored_description="Proves you can find load failure before users do",
        ),
    )
    assert milestone["description"] == "Proves you can find load failure before users do"

    # An empty authored description must not blank an existing one.
    milestone2 = {"description": "Keep me"}
    _apply_derivation_to_milestone(
        milestone2,
        MilestoneDerivation(milestone_id="s1-m1", source_hash="h"),
    )
    assert milestone2["description"] == "Keep me"
