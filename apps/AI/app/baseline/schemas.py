"""Pydantic models for baseline questionnaire AI pipelines."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


ProficiencyLevel = Literal[0, 1, 2, 3]
SkillImportance = Literal["core", "nice_to_have"]


class BarsAnchor(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    level: ProficiencyLevel = Field(..., ge=1, le=3)
    statement: str = Field(..., min_length=8, max_length=500)


class BarsLadder(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    skill_key: str = Field(..., alias="skillKey")
    skill_label: str = Field(default="", alias="skillLabel")
    domain_track: str = Field(default="", alias="domainTrack")
    anchors: list[BarsAnchor] = Field(default_factory=list)
    source_urls: list[str] = Field(default_factory=list, alias="sourceUrls")
    cached: bool = False


class ExpectedSkill(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    skill_key: str = Field(..., alias="skillKey")
    importance: SkillImportance = "core"
    label: str = ""


class KnownSkill(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    skill_key: str = Field(..., alias="skillKey")
    proficiency: ProficiencyLevel = Field(default=0, ge=0, le=3)
    source: str = ""


class SessionPlanItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    skill_key: str = Field(..., alias="skillKey")
    skill_label: str = Field(default="", alias="skillLabel")
    importance: SkillImportance = "core"
    domain_track: str = Field(default="", alias="domainTrack")


class SessionPlan(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    items: list[SessionPlanItem] = Field(default_factory=list)
    skipped_count: int = Field(default=0, alias="skippedCount")
    total_expected: int = Field(default=0, alias="totalExpected")
