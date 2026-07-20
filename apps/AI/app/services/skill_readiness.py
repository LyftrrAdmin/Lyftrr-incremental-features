"""Derived readiness from user skills vs role_level_skills expectations."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Iterable, List, Mapping, Sequence

from .taxonomy.role_level_skills_loader import (
    LevelSkillExpectation,
    get_level_skill_expectations,
)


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

    When ``skill_proficiency`` is omitted, listed profile skills default to 2
    (presence-only heuristic). When it is provided (BARS / ``user_skills``),
    assessed values win and unknown keys default to 0 — never invent a 2.
    """
    out: Dict[str, int] = {}
    prof = skill_proficiency or {}
    default = 2 if skill_proficiency is None else 0
    for key in skill_keys:
        if key in prof:
            out[key] = max(0, min(3, int(prof[key])))
        else:
            out[key] = default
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
