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


class TaggedActivity(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    action: str = Field(..., min_length=1, max_length=500)
    skill_key: str = Field(..., alias="skillKey", min_length=1)
    needs_review: bool = Field(default=False, alias="needsReview")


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
