"""Optional display-time rephrasing of BARS anchor surface text."""

from __future__ import annotations

import logging

from ..config import get_settings
from ..llm.factory import get_chat_provider
from ..services.json_extract import extract_json_object
from .schemas import BarsAnchor, BarsLadder
from .validation import validate_anchor_statement

log = logging.getLogger("app.baseline.rephrase")

_REPHRASE_SYSTEM = """You rewrite BARS behavioral anchor statements for variety.
Return ONLY JSON: {"anchors": [{"level": 1, "statement": "I can ..."}, ...]}
Rules:
- Keep the same level numbers (1, 2, 3) and the same proficiency meaning.
- Each statement must start with "I can" and stay behavioral.
- Do not add salary, certifications, or market statistics."""


async def rephrase_bars_ladder(ladder: BarsLadder) -> BarsLadder:
    """Rewrite anchor text at display time; original proficiency mapping unchanged."""
    settings = get_settings()
    if not settings.bars_rephrase_enabled:
        return ladder

    chat = get_chat_provider()
    lines = [
        f"Skill: {ladder.skill_label or ladder.skill_key}",
        f"Domain: {ladder.domain_track}",
        "Original anchors:",
    ]
    for a in sorted(ladder.anchors, key=lambda x: x.level):
        lines.append(f"  Level {a.level}: {a.statement}")
    lines.append("Rephrase each statement with different wording but same meaning.")

    try:
        text = await chat.complete(
            [
                {"role": "system", "content": _REPHRASE_SYSTEM},
                {"role": "user", "content": "\n".join(lines)},
            ],
            temperature=0.4,
        )
        raw = extract_json_object(text)
        anchors_raw = raw.get("anchors") if isinstance(raw, dict) else None
        if not isinstance(anchors_raw, list) or len(anchors_raw) != 3:
            return ladder

        rephrased: list[BarsAnchor] = []
        for item in anchors_raw:
            if not isinstance(item, dict):
                return ladder
            anchor = BarsAnchor.model_validate(item)
            err = validate_anchor_statement(anchor)
            if err:
                return ladder
            rephrased.append(anchor)

        out = ladder.model_copy(deep=True)
        out.anchors = sorted(rephrased, key=lambda a: a.level)
        out.rephrased = True
        return out
    except Exception:
        log.exception("baseline.rephrase_failed skill_key=%s", ladder.skill_key)
        return ladder
