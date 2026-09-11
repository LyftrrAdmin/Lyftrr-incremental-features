"""Adaptive questionnaire session ordering."""

from __future__ import annotations

from ..services.skills.loader import get_skill_by_key
from .schemas import (
    ClarifierPlanItem,
    ExpectedSkill,
    KnownSkill,
    RoleProficiencyTarget,
    SessionPlan,
    SessionPlanItem,
    SkillImportance,
    proficiency_target_to_level,
)


def _label(skill_key: str, fallback: str = "") -> str:
    rec = get_skill_by_key(skill_key)
    if rec:
        return rec.label
    if fallback:
        return fallback
    return skill_key.replace("_", " ").title()


def _default_target(exp: ExpectedSkill) -> RoleProficiencyTarget:
    if exp.target_proficiency is not None:
        return exp.target_proficiency
    return "intermediate" if exp.importance == "core" else "entry"


def _is_fully_known(
    key: str,
    known_by_key: dict[str, KnownSkill],
    target: RoleProficiencyTarget,
) -> bool:
    known = known_by_key.get(key)
    if known is None:
        return False
    if known.proficiency <= 0 and known.source.strip().lower() not in (
        "resume",
        "onboarding",
        "baseline_questionnaire",
    ):
        return False
    target_level = proficiency_target_to_level(target)
    if known.proficiency >= target_level:
        return True
    return known.proficiency > 0 or known.source.strip().lower() in (
        "resume",
        "onboarding",
        "baseline_questionnaire",
    )


def plan_session(
    expected_skills: list[ExpectedSkill],
    known_skills: list[KnownSkill],
    *,
    domain_track: str = "general",
    max_skills: int | None = None,
) -> SessionPlan:
    """Build ordered skill assessment list: skip known, core-first, borderline clarifiers."""
    known_by_key = {k.skill_key.strip().lower(): k for k in known_skills if k.skill_key.strip()}

    clarifiers: list[ClarifierPlanItem] = []
    clarified_keys: set[str] = set()
    skipped = 0

    for exp in expected_skills:
        key = exp.skill_key.strip().lower()
        if not key:
            continue
        target = _default_target(exp)
        known = known_by_key.get(key)
        if known is None:
            continue
        target_level = proficiency_target_to_level(target)
        if (
            exp.importance == "core"
            and 0 < known.proficiency < target_level
            and key not in clarified_keys
        ):
            clarifiers.append(
                ClarifierPlanItem(
                    skill_key=key,
                    skill_label=exp.label or _label(exp.skill_key),
                    current_proficiency=known.proficiency,
                    target_proficiency=target,
                )
            )
            clarified_keys.add(key)

    to_assess: list[tuple[SkillImportance, ExpectedSkill]] = []
    for exp in expected_skills:
        key = exp.skill_key.strip().lower()
        if not key:
            continue
        target = _default_target(exp)
        if _is_fully_known(key, known_by_key, target):
            skipped += 1
            continue
        if key in clarified_keys:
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
        target = _default_target(exp)
        items.append(
            SessionPlanItem(
                skill_key=exp.skill_key.strip().lower(),
                skill_label=exp.label or _label(exp.skill_key),
                importance=exp.importance,
                domain_track=domain_track,
                target_proficiency=target,
                # Carried through, never interpreted. The questionnaire uses it
                # to explain the question and to pick the anchor domain track;
                # sorting, the cap and the fully-known exemption above are all
                # blind to it on purpose.
                origin=exp.origin,
            )
        )
        if max_skills is not None and len(items) >= max_skills:
            break

    remaining = max(0, len(to_assess) - len(items))
    timeboxed = max_skills is not None and len(to_assess) > max_skills
    questionnaire_complete = len(items) == 0 and len(clarifiers) == 0 and remaining == 0

    return SessionPlan(
        items=items,
        clarifiers=clarifiers,
        skipped_count=skipped,
        total_expected=len(expected_skills),
        remaining_count=remaining,
        timeboxed=timeboxed,
        questionnaire_complete=questionnaire_complete,
    )
