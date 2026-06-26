"""Deterministic fallbacks when LLM derivation fails."""

from __future__ import annotations

from typing import Any

from ..services.skills.loader import lookup_skill_key
from .schemas import MilestoneSkillOutcome, TaggedActivity
from .validation import normalize_proficiency_target


def _stage_skill_candidates(stage: dict[str, Any]) -> list[tuple[str, str]]:
    """Return (skill_key, proficiency_hint) from stage skills_to_acquire."""
    out: list[tuple[str, str]] = []
    for item in stage.get("skills_to_acquire") or []:
        if not isinstance(item, dict):
            continue
        key = lookup_skill_key(
            str(item.get("skill_key") or item.get("skill_name") or item.get("skill") or "")
        )
        if not key:
            continue
        hint = str(item.get("proficiency_target") or item.get("proficiency_level") or "")
        out.append((key, hint))
    return out


def fallback_milestone_skills(
    stage: dict[str, Any],
    *,
    max_skills: int = 3,
) -> list[MilestoneSkillOutcome]:
    """Map stage skills_to_acquire onto a milestone when LLM derivation fails."""
    candidates = _stage_skill_candidates(stage)
    if not candidates:
        return []
    out: list[MilestoneSkillOutcome] = []
    seen: set[str] = set()
    for key, hint in candidates:
        if key in seen:
            continue
        seen.add(key)
        out.append(
            MilestoneSkillOutcome(
                skill_key=key,
                proficiency_target=normalize_proficiency_target(hint),
            )
        )
        if len(out) >= max_skills:
            break
    return out


def fallback_tagged_activities(
    actions: list[str],
    milestone_skills: list[MilestoneSkillOutcome],
    *,
    needs_review: bool = True,
) -> list[TaggedActivity]:
    """Assign all activities to the milestone's first skill."""
    if not actions or not milestone_skills:
        return []
    default_key = milestone_skills[0].skill_key
    return [
        TaggedActivity(
            action=text[:500],
            skill_key=default_key,
            needs_review=needs_review,
        )
        for text in actions
        if str(text).strip()
    ]
