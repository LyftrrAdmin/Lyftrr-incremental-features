"""LLM derivation of milestone skill outcomes (TI-BE-04.1)."""

from __future__ import annotations

import logging

from ..config import get_settings
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from ..services.json_extract import extract_json_object
from .fallbacks import fallback_milestone_skills
from .prompts import MILESTONE_SKILLS_SYSTEM
from .schemas import MilestoneSkillOutcome
from .taxonomy import format_stage_skills, stage_skills_json, taxonomy_prompt_block
from .validation import validate_milestone_skills

log = logging.getLogger("app.derivation.milestone_skills")


async def derive_milestone_skills(
    *,
    milestone_name: str,
    milestone_description: str,
    stage: dict[str, object],
) -> tuple[list[MilestoneSkillOutcome], bool]:
    """Return skill outcomes and whether LLM derivation succeeded."""
    stage_skills = format_stage_skills(stage)  # type: ignore[arg-type]
    allowed = {item["skillKey"] for item in stage_skills}
    if not allowed:
        return [], False

    settings = get_settings()
    if (settings.llm_chat_provider or "mock").lower() == "mock":
        fallback = fallback_milestone_skills(stage)  # type: ignore[arg-type]
        return fallback, False

    stage_keys = sorted(allowed)
    user_lines = [
        f"Milestone name: {milestone_name.strip()}",
        f"Milestone description: {milestone_description.strip()}",
        f"Stage: {stage.get('title') or stage.get('name') or ''}",
        f"Stage skills_to_acquire (normalised):\n{stage_skills_json(stage)}",  # type: ignore[arg-type]
        taxonomy_prompt_block(keys=stage_keys),
        "Return the JSON skills array for this milestone.",
    ]

    try:
        chat = get_chat_provider()
        text = await chat.complete(
            [
                {"role": "system", "content": MILESTONE_SKILLS_SYSTEM},
                {"role": "user", "content": "\n".join(user_lines)},
            ],
            temperature=0.2,
        )
        raw = extract_json_object(text)
        skills_raw = raw.get("skills") if isinstance(raw, dict) else None
        if not isinstance(skills_raw, list):
            raise ValueError("missing skills array")
        validated = validate_milestone_skills(
            skills_raw,
            allowed_keys=allowed,
        )
        if not validated:
            raise ValueError("no valid skills after validation")
        emit_json(
            log,
            logging.INFO,
            "derivation.milestone_skills.ok",
            skill_count=len(validated),
        )
        return validated, True
    except Exception as exc:
        log.warning("derivation.milestone_skills.failed err=%s", exc)
        fallback = fallback_milestone_skills(stage)  # type: ignore[arg-type]
        return fallback, False
