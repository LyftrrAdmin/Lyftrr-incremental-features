"""Pydantic models for baseline questionnaire AI pipelines."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


ProficiencyLevel = Literal[0, 1, 2, 3]
SkillImportance = Literal["core", "nice_to_have"]
RoleProficiencyTarget = Literal["entry", "intermediate", "advanced"]

#: Which role leg an expectation came from, for the questionnaire's own copy.
#: The planner carries this through and never interprets it -- ordering, the cap
#: and the fully-known exemption are all unchanged by it.
#:
#: Defaulting to "target" is wrong in principle for a caller that omits the
#: field and harmless in practice: the value is only read to build the client's
#: explanation string, and no caller old enough to omit it is asking a
#: target-origin question. Preferred over a fourth "unknown" member that the UI
#: would then have to render.
SkillOrigin = Literal["target", "shared", "current"]


def proficiency_target_to_level(target: RoleProficiencyTarget | None) -> ProficiencyLevel:
    """Map role expected proficiency label to numeric bar (1–3)."""
    if target is None:
        return 2
    mapping: dict[RoleProficiencyTarget, ProficiencyLevel] = {
        "entry": 1,
        "intermediate": 2,
        "advanced": 3,
    }
    return mapping[target]


class BarsAnchor(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    level: ProficiencyLevel = Field(..., ge=1, le=3)
    statement: str = Field(..., min_length=8, max_length=500)


class BarsLadder(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    skill_key: str = Field(..., alias="skillKey")
    skill_label: str = Field(default="", alias="skillLabel")
    domain_track: str = Field(default="", alias="domainTrack")
    role_proficiency_target: RoleProficiencyTarget | None = Field(
        default=None,
        alias="roleProficiencyTarget",
    )
    anchors: list[BarsAnchor] = Field(default_factory=list)
    source_urls: list[str] = Field(default_factory=list, alias="sourceUrls")
    cached: bool = False
    fallback_used: bool = Field(default=False, alias="fallbackUsed")
    rephrased: bool = False


class ExpectedSkill(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    skill_key: str = Field(..., alias="skillKey")
    importance: SkillImportance = "core"
    label: str = ""
    target_proficiency: RoleProficiencyTarget | None = Field(
        default=None,
        alias="targetProficiency",
    )
    origin: SkillOrigin = "target"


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
    target_proficiency: RoleProficiencyTarget | None = Field(
        default=None,
        alias="targetProficiency",
    )
    origin: SkillOrigin = "target"


class ClarifierPlanItem(BaseModel):
    """One follow-up for a borderline known skill (below role target)."""

    model_config = ConfigDict(populate_by_name=True)

    skill_key: str = Field(..., alias="skillKey")
    skill_label: str = Field(default="", alias="skillLabel")
    current_proficiency: ProficiencyLevel = Field(..., alias="currentProficiency")
    target_proficiency: RoleProficiencyTarget = Field(..., alias="targetProficiency")
    prompt: str = Field(
        default="Can you share a specific example that shows you meet the next level?",
    )


class SessionPlan(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    items: list[SessionPlanItem] = Field(default_factory=list)
    clarifiers: list[ClarifierPlanItem] = Field(default_factory=list)
    skipped_count: int = Field(default=0, alias="skippedCount")
    total_expected: int = Field(default=0, alias="totalExpected")
    remaining_count: int = Field(default=0, alias="remainingCount")
    timeboxed: bool = False
    questionnaire_complete: bool = Field(default=False, alias="questionnaireComplete")


class UserSkillUpsertPayload(BaseModel):
    """Backend-friendly row for upserting user_skills (AI does not persist)."""

    model_config = ConfigDict(populate_by_name=True)

    skill_key: str = Field(..., alias="skillKey")
    proficiency: ProficiencyLevel
    source: str = "baseline_questionnaire"
    not_relevant: bool = Field(default=False, alias="notRelevant")
