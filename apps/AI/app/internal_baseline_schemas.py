"""Pydantic contracts for internal baseline routes."""

from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

from .baseline.schemas import (
    BarsLadder,
    ExpectedSkill,
    KnownSkill,
    RoleProficiencyTarget,
    SessionPlan,
    UserSkillUpsertPayload,
)


class GenerateAnchorsRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    skill_key: str = Field(..., alias="skillKey", min_length=1)
    domain_track: str = Field(default="general", alias="domainTrack")
    use_search: bool = Field(default=True, alias="useSearch")
    taxonomy_version: Optional[str] = Field(default=None, alias="taxonomyVersion")
    role_proficiency_target: Optional[RoleProficiencyTarget] = Field(
        default=None,
        alias="roleProficiencyTarget",
    )
    rephrase: bool = Field(
        default=False,
        description="When true and BARS_REPHRASE_ENABLED, rewrite anchor text at display time.",
    )


class GenerateAnchorsResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    ladder: BarsLadder


class PlanSessionRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    expected_skills: List[ExpectedSkill] = Field(default_factory=list, alias="expectedSkills")
    known_skills: List[KnownSkill] = Field(default_factory=list, alias="knownSkills")
    domain_track: str = Field(default="general", alias="domainTrack")
    max_skills: Optional[int] = Field(default=None, alias="maxSkills", ge=1, le=50)


class PlanSessionResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    plan: SessionPlan


class ScoreAnswerRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    skill_key: str = Field(..., alias="skillKey")
    chosen_anchor_level: Optional[Literal[0, 1, 2, 3]] = Field(
        default=None,
        alias="chosenAnchorLevel",
    )
    not_relevant: bool = Field(default=False, alias="notRelevant")
    never_used: bool = Field(default=False, alias="neverUsed")


class ScoreAnswerResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    skill_key: str = Field(..., alias="skillKey")
    proficiency: Literal[0, 1, 2, 3]
    source: str = "baseline_questionnaire"
    not_relevant: bool = Field(default=False, alias="notRelevant")
    upsert: UserSkillUpsertPayload
