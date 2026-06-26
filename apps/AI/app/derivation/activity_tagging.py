"""LLM tagging of activities with primary skill keys (TI-BE-05.1)."""

from __future__ import annotations

import json
import logging

from ..config import get_settings
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from ..services.json_extract import extract_json_object
from .fallbacks import fallback_tagged_activities
from .prompts import ACTIVITY_TAGGING_SYSTEM
from .schemas import MilestoneSkillOutcome, TaggedActivity
from .validation import validate_tagged_activities

log = logging.getLogger("app.derivation.activity_tagging")


async def tag_activities_with_skills(
    actions: list[str],
    milestone_skills: list[MilestoneSkillOutcome],
) -> tuple[list[TaggedActivity], bool]:
    """Assign one primary skill_key per activity string."""
    clean_actions = [str(a).strip() for a in actions if str(a).strip()]
    if not clean_actions or not milestone_skills:
        return [], False

    allowed = {s.skill_key for s in milestone_skills}
    settings = get_settings()
    if (settings.llm_chat_provider or "mock").lower() == "mock":
        return fallback_tagged_activities(clean_actions, milestone_skills, needs_review=True), False

    skill_lines = [
        {"skillKey": s.skill_key, "proficiencyTarget": s.proficiency_target}
        for s in milestone_skills
    ]
    user_lines = [
        "Milestone derived skills:",
        json.dumps(skill_lines, indent=2),
        "Activities to tag:",
    ]
    for i, action in enumerate(clean_actions, start=1):
        user_lines.append(f"{i}. {action}")
    user_lines.append("Return one tag per activity in the same order.")

    try:
        chat = get_chat_provider()
        text = await chat.complete(
            [
                {"role": "system", "content": ACTIVITY_TAGGING_SYSTEM},
                {"role": "user", "content": "\n".join(user_lines)},
            ],
            temperature=0.15,
        )
        raw = extract_json_object(text)
        tags_raw = raw.get("tags") if isinstance(raw, dict) else None
        if not isinstance(tags_raw, list):
            raise ValueError("missing tags array")
        validated = validate_tagged_activities(
            tags_raw,
            allowed_keys=allowed,
            action_texts=clean_actions,
        )
        if len(validated) < len(clean_actions):
            tagged_actions = {t.action.strip().lower() for t in validated}
            for action in clean_actions:
                if action.strip().lower() not in tagged_actions:
                    validated.append(
                        fallback_tagged_activities([action], milestone_skills)[0]
                    )
        all_confident = all(not t.needs_review for t in validated)
        emit_json(
            log,
            logging.INFO,
            "derivation.activity_tagging.ok",
            activity_count=len(validated),
            needs_review_count=sum(1 for t in validated if t.needs_review),
        )
        return validated[: len(clean_actions)], all_confident
    except Exception as exc:
        log.warning("derivation.activity_tagging.failed err=%s", exc)
        return fallback_tagged_activities(
            clean_actions,
            milestone_skills,
            needs_review=True,
        ), False
