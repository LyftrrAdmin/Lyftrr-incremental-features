"""Generate and cache BARS anchor ladders via LLM (+ optional web search)."""

from __future__ import annotations

import logging
import time
from typing import List

from ..config import get_settings
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from ..services.skills.loader import get_skill_by_key
from ..services.json_extract import extract_json_object
from .anchor_cache import get_cached_ladder, set_cached_ladder
from .domain_context import fetch_domain_context
from .prompts import BARS_ANCHOR_SYSTEM
from .schemas import BarsAnchor, BarsLadder
from .validation import validate_bars_ladder

log = logging.getLogger("app.baseline.anchor_generator")

_MAX_REGENERATE = 2


def _skill_label(skill_key: str) -> str:
    rec = get_skill_by_key(skill_key)
    if rec:
        return rec.label
    return skill_key.replace("_", " ").title()


async def generate_bars_ladder(
    skill_key: str,
    domain_track: str,
    *,
    use_search: bool = True,
    taxonomy_version: str | None = None,
) -> BarsLadder:
    """Return cached ladder or generate, validate, and cache a new one."""
    settings = get_settings()
    tv = taxonomy_version or settings.bars_taxonomy_version
    sk = skill_key.strip().lower()
    dt = (domain_track or "general").strip().lower()

    cached = await get_cached_ladder(sk, dt, taxonomy_version=tv)
    if cached is not None:
        emit_json(
            log,
            logging.INFO,
            "baseline.anchor_cache.hit",
            skill_key=sk,
            domain_track=dt,
        )
        return cached

    t0 = time.perf_counter()
    emit_json(
        log,
        logging.INFO,
        "baseline.anchor_generate.started",
        skill_key=sk,
        domain_track=dt,
    )

    domain_block = ""
    source_urls: List[str] = []
    if use_search and settings.web_search_enabled:
        domain_block, source_urls = await fetch_domain_context(sk, dt)

    label = _skill_label(sk)
    user_lines = [
        f"Skill key: {sk}",
        f"Skill label: {label}",
        f"Domain / track: {dt}",
        "Generate the BARS ladder JSON.",
    ]
    if domain_block:
        user_lines.append("\nDomain context from web search (use for behavioral wording only):\n")
        user_lines.append(domain_block)

    chat = get_chat_provider()
    ladder: BarsLadder | None = None
    last_errors: list[str] = []

    for attempt in range(_MAX_REGENERATE + 1):
        messages = [
            {"role": "system", "content": BARS_ANCHOR_SYSTEM},
            {"role": "user", "content": "\n".join(user_lines)},
        ]
        if last_errors:
            messages.append(
                {
                    "role": "user",
                    "content": "Fix these validation errors and regenerate:\n- "
                    + "\n- ".join(last_errors),
                }
            )
        text = await chat.complete(messages, temperature=0.25)
        raw = extract_json_object(text)
        anchors_raw = raw.get("anchors") if isinstance(raw, dict) else None
        anchors: list[BarsAnchor] = []
        if isinstance(anchors_raw, list):
            for item in anchors_raw:
                if isinstance(item, dict):
                    anchors.append(BarsAnchor.model_validate(item))
        ladder = BarsLadder(
            skill_key=sk,
            skill_label=label,
            domain_track=dt,
            anchors=anchors,
            source_urls=list(dict.fromkeys(source_urls)),
            cached=False,
        )
        last_errors = validate_bars_ladder(ladder)
        if not last_errors:
            break

    if ladder is None or last_errors:
        raise ValueError(
            f"BARS validation failed for {sk}/{dt}: {'; '.join(last_errors) or 'unknown'}"
        )

    await set_cached_ladder(ladder, taxonomy_version=tv)
    emit_json(
        log,
        logging.INFO,
        "baseline.anchor_generate.completed",
        skill_key=sk,
        domain_track=dt,
        duration_ms=round((time.perf_counter() - t0) * 1000, 2),
        source_url_count=len(ladder.source_urls),
    )
    return ladder
