"""Adaptive questionnaire session ordering."""

from __future__ import annotations

from ..services.skills.loader import get_skill_by_key
from .schemas import ExpectedSkill, KnownSkill, SessionPlan, SessionPlanItem, SkillImportance


def _label(skill_key: str, fallback: str = "") -> str:
    rec = get_skill_by_key(skill_key)
    if rec:
        return rec.label
    if fallback:
        return fallback
    return skill_key.replace("_", " ").title()


def plan_session(
    expected_skills: list[ExpectedSkill],
    known_skills: list[KnownSkill],
    *,
    domain_track: str = "general",
    max_skills: int | None = None,
) -> SessionPlan:
    """Build ordered skill assessment list: skip known, core before nice_to_have."""
    known_keys = {
        k.skill_key.strip().lower()
        for k in known_skills
        if k.proficiency > 0 or k.source.strip().lower() in ("resume", "onboarding", "baseline_questionnaire")
    }

    to_assess: list[tuple[SkillImportance, ExpectedSkill]] = []
    skipped = 0
    for exp in expected_skills:
        key = exp.skill_key.strip().lower()
        if not key:
            continue
        if key in known_keys:
            skipped += 1
            continue
        to_assess.append((exp.importance, exp))

    def sort_key(pair: tuple[SkillImportance, ExpectedSkill]) -> tuple[int, str]:
        importance, exp = pair
        tier = 0 if importance == "core" else 1
        return (tier, exp.skill_key)

    to_assess.sort(key=sort_key)

    items: list[SessionPlanItem] = []
    for _, exp in to_assess:
        items.append(
            SessionPlanItem(
                skill_key=exp.skill_key.strip().lower(),
                skill_label=exp.label or _label(exp.skill_key),
                importance=exp.importance,
                domain_track=domain_track,
            )
        )
        if max_skills is not None and len(items) >= max_skills:
            break

    return SessionPlan(
        items=items,
        skipped_count=skipped,
        total_expected=len(expected_skills),
    )
