"""Deterministic "light" derivation for stages past the detail threshold.

Stages 1..N (N = ``Settings.trajectory_detailed_stage_count``) keep the full
LLM derivation pipeline. Stages > N are light: their milestones carry the
payload's own recommended actions as single-sentence checkable rows, tagged
round-robin against the stage's skills — zero LLM calls, zero I/O.
"""

from __future__ import annotations

from typing import Any

from ..services.skills.loader import lookup_skill_key
from .schemas import MilestoneDerivation, MilestoneSkillOutcome, TaggedActivity


def is_light_stage(stage_number: int, detailed_stage_count: int) -> bool:
    return stage_number > max(0, detailed_stage_count)


def _resolve_stage_skill_keys(catalog_stage: dict[str, Any]) -> list[str]:
    """Canonical skill keys for a stage, deduped, in stage order.

    Rows without a resolvable key are skipped — a light milestone never
    invents a skill key (the backend's synthesize fallback owns the
    zero-skills case).
    """
    keys: list[str] = []
    seen: set[str] = set()
    for row in catalog_stage.get("skills_to_acquire") or []:
        if not isinstance(row, dict):
            continue
        key = str(row.get("skill_key") or "").strip()
        if not key:
            name = str(row.get("skill_name") or "").strip()
            key = (lookup_skill_key(name) or "") if name else ""
        if key and key not in seen:
            seen.add(key)
            keys.append(key)
    return keys


def build_light_derivation(
    *,
    stage_number: int,
    sort_order: int,
    actions: list[str],
    catalog_stage: dict[str, Any],
    source_hash: str,
) -> MilestoneDerivation:
    """Build a complete MilestoneDerivation without any LLM call.

    ``details`` stays ``[]`` and ``gain`` stays ``None`` on every row — the
    light UI contract — and ``authored_description`` stays ``""`` so the
    milestone's own (blanked) description is never overwritten.
    """
    keys = _resolve_stage_skill_keys(catalog_stage)

    tagged: list[TaggedActivity] = []
    if keys:
        for idx, action in enumerate(actions):
            text = str(action or "").strip()
            if not text:
                continue
            tagged.append(
                TaggedActivity(
                    action=text[:500],
                    skill_key=keys[idx % len(keys)],
                    needs_review=False,
                    details=[],
                    gain=None,
                )
            )

    return MilestoneDerivation(
        milestone_id=f"s{stage_number}-m{sort_order}",
        source_hash=source_hash,
        skills_to_develop=[
            MilestoneSkillOutcome(skill_key=k, proficiency_target="intermediate")
            for k in keys
        ],
        tagged_activities=tagged,
        derivation_status="derived",
        authored_description="",
    )
