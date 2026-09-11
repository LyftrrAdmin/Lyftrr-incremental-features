"""Gate and order tagged activities against the user's readiness gap."""

from __future__ import annotations

from typing import Any, Mapping, Sequence

_PROFICIENCY_TARGET_INT = {
    "entry": 1,
    "intermediate": 2,
    "advanced": 3,
}


def _target_int(value: str | None) -> int:
    return _PROFICIENCY_TARGET_INT.get((value or "intermediate").strip().lower(), 2)


def _skill_targets(milestone: Mapping[str, Any]) -> dict[str, int]:
    out: dict[str, int] = {}
    for item in milestone.get("skillsToDevelop") or milestone.get("skills_to_develop") or []:
        if not isinstance(item, Mapping):
            continue
        key = str(item.get("skillKey") or item.get("skill_key") or "").strip()
        if not key:
            continue
        out[key] = _target_int(
            str(item.get("proficiencyTarget") or item.get("proficiency_target") or "")
        )
    return out


#: Never personalise a milestone below this many rows. Three is the same floor
#: the authoring ladder uses before it retries: below it, milestone completion
#: goes back to reading 0%, 50% or 100%.
MIN_PERSONALIZED_ROWS = 3


def skill_cleared(
    skill_key: str,
    *,
    skill_proficiency: Mapping[str, int],
    target: int,
) -> bool:
    return int(skill_proficiency.get(skill_key, 0)) >= target


def personalize_tagged_activities(
    milestone: dict[str, Any],
    *,
    skill_proficiency: Mapping[str, int] | None,
    gap_skill_keys: Sequence[str] | None,
) -> None:
    """Drop activities for cleared skills; order remaining by readiness gap.

    Mutates ``milestone`` in place. When every activity is cleared, keeps the
    original list (already-ready milestones still show their activity set).
    """
    tagged = milestone.get("taggedActivities") or milestone.get("tagged_activities")
    if not isinstance(tagged, list) or not tagged:
        return

    prof = skill_proficiency or {}
    gap_set = {str(k).strip() for k in (gap_skill_keys or []) if str(k).strip()}
    targets = _skill_targets(milestone)

    def skill_key_of(item: Mapping[str, Any]) -> str:
        return str(item.get("skillKey") or item.get("skill_key") or "").strip()

    active: list[dict[str, Any]] = []
    for raw in tagged:
        if not isinstance(raw, dict):
            continue
        key = skill_key_of(raw)
        if not key:
            active.append(raw)
            continue
        target = targets.get(key, 2)
        if skill_cleared(key, skill_proficiency=prof, target=target):
            continue
        active.append(raw)

    if not active:
        active = [item for item in tagged if isinstance(item, dict)]

    # Floor the drop at MIN_PERSONALIZED_ROWS.
    #
    # Without this, a Riser who has already cleared most of a milestone's
    # skills can be personalised down to one or two rows - which is exactly
    # the coarse-progress defect this work exists to fix, reintroduced
    # per-user and invisible to the offline eval, because the eval measures
    # the authored set and not the personalised one. Rows for cleared skills
    # are less useful to that Riser, but a checklist that can only read 0%,
    # 50% or 100% is worse.
    #
    # The floor only applies to milestones that had more than MIN rows to
    # begin with: it defends granularity that exists, it does not manufacture
    # it. A milestone authored with three or fewer rows keeps the original
    # gating behaviour untouched, which is what the pre-existing
    # cleared-skill test asserts.
    if len(tagged) > MIN_PERSONALIZED_ROWS and len(active) < MIN_PERSONALIZED_ROWS:
        kept = {id(item) for item in active}
        for item in tagged:
            if len(active) >= MIN_PERSONALIZED_ROWS:
                break
            if isinstance(item, dict) and id(item) not in kept:
                active.append(item)
                kept.add(id(item))

    active.sort(
        key=lambda item: (
            0 if skill_key_of(item) in gap_set else 1,
            skill_key_of(item),
            str(item.get("action") or ""),
        )
    )

    milestone["taggedActivities"] = active
    milestone["recommendedActions"] = [
        str(item.get("action") or "").strip()
        for item in active
        if str(item.get("action") or "").strip()
    ]
