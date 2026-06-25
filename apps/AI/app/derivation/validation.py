"""Validate LLM derivation outputs against the skills taxonomy."""

from __future__ import annotations

from ..services.skills.loader import get_skill_by_key, lookup_skill_key
from .schemas import MilestoneSkillOutcome, ProficiencyTarget, TaggedActivity

_VALID_PROFICIENCY: frozenset[str] = frozenset({"entry", "intermediate", "advanced"})


def normalize_proficiency_target(value: str | None) -> ProficiencyTarget:
    raw = (value or "intermediate").strip().lower()
    if raw in ("beginner", "basic", "1", "entry"):
        return "entry"
    if raw in ("advanced", "expert", "3"):
        return "advanced"
    if raw in _VALID_PROFICIENCY:
        return raw  # type: ignore[return-value]
    return "intermediate"


def validate_skill_key(skill_key: str) -> str | None:
    """Return canonical key if valid, else None."""
    resolved = lookup_skill_key(skill_key) or (
        skill_key.strip().lower() if get_skill_by_key(skill_key.strip().lower()) else None
    )
    return resolved


def validate_milestone_skills(
    raw_items: list[dict[str, object]],
    *,
    allowed_keys: set[str] | None = None,
    max_items: int = 6,
) -> list[MilestoneSkillOutcome]:
    """Parse and validate milestone skill outcomes."""
    out: list[MilestoneSkillOutcome] = []
    seen: set[str] = set()
    for item in raw_items[:max_items]:
        if not isinstance(item, dict):
            continue
        key_raw = str(item.get("skillKey") or item.get("skill_key") or "").strip()
        if not key_raw:
            continue
        key = validate_skill_key(key_raw)
        if not key or key in seen:
            continue
        if allowed_keys is not None and key not in allowed_keys:
            continue
        seen.add(key)
        prof = normalize_proficiency_target(
            str(item.get("proficiencyTarget") or item.get("proficiency_target") or "")
        )
        out.append(MilestoneSkillOutcome(skill_key=key, proficiency_target=prof))
    return out


def validate_tagged_activities(
    raw_items: list[dict[str, object]],
    *,
    allowed_keys: set[str],
    action_texts: list[str],
) -> list[TaggedActivity]:
    """Parse activity tags; must reference allowed milestone skill keys."""
    if not allowed_keys:
        return []
    default_key = sorted(allowed_keys)[0]
    out: list[TaggedActivity] = []
    for idx, item in enumerate(raw_items):
        if not isinstance(item, dict):
            continue
        action = str(item.get("action") or "").strip()
        if not action and idx < len(action_texts):
            action = action_texts[idx].strip()
        if not action:
            continue
        key_raw = str(item.get("skillKey") or item.get("skill_key") or "").strip()
        key = validate_skill_key(key_raw) if key_raw else None
        confident = bool(item.get("confident", True))
        needs_review = bool(item.get("needsReview") or item.get("needs_review", False))
        if key is None or key not in allowed_keys:
            key = default_key
            needs_review = True
            confident = False
        if not confident:
            needs_review = True
        out.append(
            TaggedActivity(
                action=action[:500],
                skill_key=key,
                needs_review=needs_review,
            )
        )
    return out
