"""Skills taxonomy context for derivation prompts."""

from __future__ import annotations

import json
from typing import Any

from ..services.skills.loader import get_skill_by_key, list_skill_keys, lookup_skill_key
from ..services.skills.types import SkillRecord


def format_stage_skills(stage: dict[str, Any]) -> list[dict[str, str]]:
    """Normalise stage skills_to_acquire for prompts."""
    out: list[dict[str, str]] = []
    for item in stage.get("skills_to_acquire") or []:
        if not isinstance(item, dict):
            continue
        key = lookup_skill_key(
            str(item.get("skill_key") or item.get("skill_name") or item.get("skill") or "")
        )
        label = str(item.get("skill_name") or item.get("skill") or key or "").strip()
        if key:
            rec = get_skill_by_key(key)
            if rec:
                label = rec.label
            out.append({"skillKey": key, "label": label})
    return out


def taxonomy_prompt_block(*, keys: list[str] | None = None) -> str:
    """Compact taxonomy listing for LLM prompts."""
    use_keys = keys if keys is not None else list_skill_keys()
    lines = ["Skills taxonomy (use skillKey values only):"]
    for key in use_keys:
        rec: SkillRecord | None = get_skill_by_key(key)
        if rec:
            lines.append(f"- {key}: {rec.label}")
        else:
            lines.append(f"- {key}")
    return "\n".join(lines)


def stage_skills_json(stage: dict[str, Any]) -> str:
    return json.dumps(format_stage_skills(stage), indent=2)
