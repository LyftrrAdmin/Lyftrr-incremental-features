"""Map questionnaire answers to proficiency scores."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field

from .schemas import ProficiencyLevel, UserSkillUpsertPayload


class ScoreAnswerResult(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    skill_key: str = Field(..., alias="skillKey")
    proficiency: ProficiencyLevel
    source: str = "baseline_questionnaire"
    not_relevant: bool = Field(default=False, alias="notRelevant")
    upsert: UserSkillUpsertPayload


def score_answer(
    skill_key: str,
    *,
    chosen_anchor_level: ProficiencyLevel | None = None,
    not_relevant: bool = False,
    never_used: bool = False,
) -> ScoreAnswerResult:
    """Convert a BARS pick into a stored proficiency value and upsert payload."""
    sk = skill_key.strip().lower()
    if not_relevant:
        upsert = UserSkillUpsertPayload(
            skill_key=sk,
            proficiency=0,
            source="baseline_questionnaire",
            not_relevant=True,
        )
        return ScoreAnswerResult(
            skill_key=sk,
            proficiency=0,
            not_relevant=True,
            upsert=upsert,
        )
    if never_used or chosen_anchor_level == 0:
        upsert = UserSkillUpsertPayload(
            skill_key=sk,
            proficiency=0,
            source="baseline_questionnaire",
            not_relevant=False,
        )
        return ScoreAnswerResult(skill_key=sk, proficiency=0, upsert=upsert)
    if chosen_anchor_level is None:
        raise ValueError("chosen_anchor_level required unless not_relevant or never_used")
    if chosen_anchor_level not in (1, 2, 3):
        raise ValueError("chosen_anchor_level must be 1, 2, or 3")
    upsert = UserSkillUpsertPayload(
        skill_key=sk,
        proficiency=chosen_anchor_level,
        source="baseline_questionnaire",
        not_relevant=False,
    )
    return ScoreAnswerResult(
        skill_key=sk,
        proficiency=chosen_anchor_level,
        upsert=upsert,
    )
