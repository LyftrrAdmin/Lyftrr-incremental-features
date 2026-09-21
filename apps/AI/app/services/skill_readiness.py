"""Derived readiness from user skills vs role_level_skills expectations."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Iterable, List, Mapping, Sequence

from .taxonomy.role_level_skills_loader import (
    UNSTATED_PROFICIENCY_DEFAULT,
    LevelSkillExpectation,
    get_level_skill_expectations,
)

__all__ = [
    "UNSTATED_PROFICIENCY_DEFAULT",
    "SkillGap",
    "ReadinessAssessment",
    "assess_readiness",
    "core_gap_skill_keys",
]


@dataclass(frozen=True)
class SkillGap:
    skill_key: str
    importance: str
    target_proficiency: int
    actual_proficiency: int
    gap: int


@dataclass(frozen=True)
class ReadinessAssessment:
    start_gaps: tuple[SkillGap, ...]
    target_gaps: tuple[SkillGap, ...]
    start_core_missing: int
    target_core_missing: int


def _proficiency_map(
    skill_keys: Sequence[str],
    skill_proficiency: Mapping[str, int] | None,
) -> Dict[str, int]:
    """Build proficiency-by-key for gap compare.

    Assessed values (BARS / ``user_skills``) always win. A skill the profile
    claims but carries no assessed value for reads as
    ``UNSTATED_PROFICIENCY_DEFAULT`` (1), whether ``skill_proficiency`` is
    ``None`` or an empty mapping.

    There used to be a split here — 2 when the argument was ``None``, 0 when it
    was a dict. It was wrong twice over. The ``None`` branch was unreachable
    from the caller that matters (``ProfileFields.skill_proficiency`` is a
    ``default_factory=dict`` field, so it is always ``{}``), and the dict branch
    read 0 for exactly the input the scoring leg in
    ``role_level_skills_loader`` read as 2 — the same profile scored as "none"
    here and "working proficiency" there. One shared default, imported rather
    than repeated, is what stops that recurring.
    """
    out: Dict[str, int] = {}
    prof = skill_proficiency or {}
    for key in skill_keys:
        if key in prof:
            out[key] = max(0, min(3, int(prof[key])))
        else:
            out[key] = UNSTATED_PROFICIENCY_DEFAULT
    for key, value in prof.items():
        if key not in out:
            out[key] = max(0, min(3, int(value)))
    return out


def _gaps_for_level(
    level_id: str | None,
    proficiency_by_key: Mapping[str, int],
) -> tuple[SkillGap, ...]:
    if not level_id:
        return ()
    expectations: tuple[LevelSkillExpectation, ...] = get_level_skill_expectations(level_id)
    gaps: List[SkillGap] = []
    for exp in expectations:
        target = max(1, min(3, exp.min_proficiency))
        actual = int(proficiency_by_key.get(exp.skill_key, 0))
        gap = max(0, target - actual)
        if gap > 0 or exp.importance == "core":
            gaps.append(
                SkillGap(
                    skill_key=exp.skill_key,
                    importance=exp.importance,
                    target_proficiency=target,
                    actual_proficiency=actual,
                    gap=gap,
                )
            )
    gaps.sort(key=lambda g: (-g.gap, g.importance != "core", g.skill_key))
    return tuple(g for g in gaps if g.gap > 0)


def assess_readiness(
    *,
    start_level_id: str | None,
    target_level_id: str | None,
    profile_skill_keys: Sequence[str] | Iterable[str],
    skill_proficiency: Mapping[str, int] | None = None,
) -> ReadinessAssessment:
    """Compare user proficiency to role_level_skills for start and target levels."""
    keys = list(dict.fromkeys([*list(profile_skill_keys), *(skill_proficiency or {})]))
    prof_map = _proficiency_map(keys, skill_proficiency)
    start_gaps = _gaps_for_level(start_level_id, prof_map)
    target_gaps = _gaps_for_level(target_level_id, prof_map)
    start_core = sum(1 for g in start_gaps if g.importance == "core")
    target_core = sum(1 for g in target_gaps if g.importance == "core")
    return ReadinessAssessment(
        start_gaps=start_gaps,
        target_gaps=target_gaps,
        start_core_missing=start_core,
        target_core_missing=target_core,
    )


def core_gap_skill_keys(assessment: ReadinessAssessment) -> List[str]:
    """Missing core skills for transition readiness (for roadmap emphasis)."""
    return [g.skill_key for g in assessment.target_gaps if g.importance == "core"]
