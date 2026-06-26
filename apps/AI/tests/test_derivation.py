"""Tests for milestone skill derivation and activity tagging."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.derivation.activity_tagging import tag_activities_with_skills
from app.derivation.fallbacks import fallback_milestone_skills, fallback_tagged_activities
from app.derivation.pipeline import enrich_milestones_payload, milestone_id
from app.derivation.schemas import MilestoneSkillOutcome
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
