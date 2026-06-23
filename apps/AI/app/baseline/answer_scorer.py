"""Map questionnaire answers to proficiency scores."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from .schemas import ProficiencyLevel


class ScoreAnswerResult(BaseModel):
    skill_key: str
    proficiency: ProficiencyLevel
    source: str = "baseline_questionnaire"
    not_relevant: bool = False


def score_answer(
    skill_key: str,
    *,
    chosen_anchor_level: ProficiencyLevel | None = None,
    not_relevant: bool = False,
    never_used: bool = False,
) -> ScoreAnswerResult:
    """Convert a BARS pick into a stored proficiency value."""
    sk = skill_key.strip().lower()
    if not_relevant:
        return ScoreAnswerResult(skill_key=sk, proficiency=0, not_relevant=True)
    if never_used or chosen_anchor_level == 0:
        return ScoreAnswerResult(skill_key=sk, proficiency=0)
    if chosen_anchor_level is None:
        raise ValueError("chosen_anchor_level required unless not_relevant or never_used")
    if chosen_anchor_level not in (1, 2, 3):
        raise ValueError("chosen_anchor_level must be 1, 2, or 3")
    return ScoreAnswerResult(skill_key=sk, proficiency=chosen_anchor_level)
