"""Optional web search for domain context when generating BARS anchors."""

from __future__ import annotations

import logging

from ..observability import emit_json
from ..search.factory import get_web_search_provider
from ..search.format import format_snippets_for_llm

log = logging.getLogger("app.baseline.domain_context")


async def fetch_domain_context(skill_key: str, domain_track: str) -> tuple[str, list[str]]:
    """Search for role/domain context; return formatted block and source URLs."""
    provider = get_web_search_provider()
    if provider is None:
        return "", []

    label = (skill_key or "").replace("_", " ")
    track = (domain_track or "general").replace("_", " ")
    query = f"{label} {track} typical responsibilities skills India tech"
    try:
        results = await provider.search(query, max_results=4)
    except Exception as exc:
        emit_json(
            log,
            logging.WARNING,
            "baseline.domain_context.search_failed",
            skill_key=skill_key,
            error=str(exc),
        )
        return "", []

    urls = [r.url for r in results if r.url]
    emit_json(
        log,
        logging.INFO,
        "search.call",
        pipeline="baseline",
        query_len=len(query),
        result_count=len(results),
    )
    if not results:
        return "", []
    return format_snippets_for_llm(results), urls
