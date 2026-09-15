"""Pydantic models for trajectory LLM derivations."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ProficiencyTarget = Literal["entry", "intermediate", "advanced"]
DerivationStatus = Literal["derived", "pending_derivation", "cached"]


class MilestoneSkillOutcome(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    skill_key: str = Field(..., alias="skillKey", min_length=1)
    proficiency_target: ProficiencyTarget = Field(
        default="intermediate",
        alias="proficiencyTarget",
    )


class ActionDetail(BaseModel):
    """One indented, read-only line naming what an action row covers.

    Not checkable and not counted: detail lines never enter the activity
    rollup, which is why splitting rows is what restores progress
    granularity. Spec 02 section 5.2.
    """

    model_config = ConfigDict(populate_by_name=True)

    text: str = Field(..., min_length=3, max_length=120)


class TaggedActivity(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    action: str = Field(..., min_length=1, max_length=500)
    skill_key: str = Field(..., alias="skillKey", min_length=1)
    needs_review: bool = Field(default=False, alias="needsReview")
    # New in the action-row work. Both optional with defaults, so a
    # MilestoneDerivation cached before this change still parses - asserted in
    # tests/test_derivation.py rather than assumed.
    details: list[ActionDetail] = Field(default_factory=list, max_length=4)
    gain: str | None = Field(default=None, max_length=200)


class MilestoneDerivation(BaseModel):
    """Cached derivation payload for one milestone."""

    model_config = ConfigDict(populate_by_name=True)

    milestone_id: str = Field(..., alias="milestoneId")
    source_hash: str = Field(..., alias="sourceHash")
    skills_to_develop: list[MilestoneSkillOutcome] = Field(
        default_factory=list,
        alias="skillsToDevelop",
    )
    tagged_activities: list[TaggedActivity] = Field(
        default_factory=list,
        alias="taggedActivities",
    )
    derivation_status: DerivationStatus = Field(
        default="derived",
        alias="derivationStatus",
    )
    #: Description authored alongside the action rows, when LLM authoring ran.
    #: Empty means "leave the milestone's own description alone". Optional with
    #: a default so an entry cached before this field still parses.
    authored_description: str = Field(default="", alias="authoredDescription")
