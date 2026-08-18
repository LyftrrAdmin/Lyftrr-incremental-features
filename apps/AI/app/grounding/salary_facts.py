"""Extract structured salary facts from web search snippets via LLM."""

from __future__ import annotations

import asyncio
import logging
import time
from typing import List, Tuple

from ..config import get_settings
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from ..search.factory import get_web_search_provider
from ..search.format import format_snippets_for_llm
from ..services.json_extract import extract_json_object
from .query_planner import salary_search_queries
from .schemas import GroundedSalaryFacts, RoleSalaryFacts, SalaryTierFacts

log = logging.getLogger("app.grounding.salary_facts")

_EXTRACT_SYSTEM = """You extract Indian salary ranges (INR, annual) from web search snippets.
Return ONLY JSON:
{
  "start_role": {
    "role_title": "string",
    "tier_1": {"min_inr": 0, "max_inr": 0, "median_inr": 0},
    "tier_2": {"min_inr": 0, "max_inr": 0, "median_inr": 0}
  },
  "target_role": { ... same shape ... },
  "data_confidence_score": 0.0-1.0
}
Rules:
- tier_1 = metro tier-1 cities (Bangalore, Mumbai, Delhi NCR); tier_2 = other Indian cities.
- All amounts are annual INR integers (e.g. 2400000 for 24 LPA).
- min_inr <= median_inr <= max_inr for each tier present.
- Use ONLY numbers supported by the snippets; if insufficient data, omit that tier (null).
- Do not invent figures not grounded in the snippets."""


def _parse_role(raw: object) -> RoleSalaryFacts | None:
    if not isinstance(raw, dict):
        return None

    def tier(name: str) -> SalaryTierFacts | None:
        t = raw.get(name)
        if not isinstance(t, dict):
            return None
        try:
            lo = int(t.get("min_inr") or 0)
            hi = int(t.get("max_inr") or 0)
            med = int(t.get("median_inr") or (lo + hi) // 2)
            if lo <= 0 or hi <= 0:
                return None
            if med < lo:
                med = lo
            if med > hi:
                med = hi
            return SalaryTierFacts(min_inr=lo, max_inr=hi, median_inr=med)
        except (TypeError, ValueError):
            return None

    t1 = tier("tier_1")
    t2 = tier("tier_2")
    if t1 is None and t2 is None:
        return None
    return RoleSalaryFacts(
        role_title=str(raw.get("role_title") or ""),
        tier_1=t1,
        tier_2=t2,
    )


async def gather_grounded_salary_facts(
    start_role: str,
    target_role: str,
    *,
    industry: str = "",
) -> GroundedSalaryFacts | None:
    """Search the web and extract salary tiers; None if search disabled or empty."""
    settings = get_settings()
    if not settings.trajectory_grounded_salary_enabled:
        return None

    provider = get_web_search_provider()
    if provider is None:
        emit_json(log, logging.INFO, "grounded.salary_skipped", reason="search_disabled")
        return None

    t0 = time.perf_counter()
    queries = salary_search_queries(start_role, target_role, industry=industry)
    all_results = []
    all_urls: List[str] = []

    async def _search_one(q: str) -> Tuple[list, List[str]]:
        try:
            batch = await provider.search(q, max_results=4)
            emit_json(
                log,
                logging.INFO,
                "search.call",
                pipeline="grounded_salary",
                query_len=len(q),
                result_count=len(batch),
            )
            return batch, [r.url for r in batch if r.url]
        except Exception as exc:
            emit_json(
                log,
                logging.WARNING,
                "grounded.salary_search_failed",
                query=q[:80],
                error=str(exc),
            )
            return [], []

    for batch, urls in await asyncio.gather(*[_search_one(q) for q in queries]):
        all_results.extend(batch)
        all_urls.extend(urls)

    if not all_results:
        emit_json(log, logging.INFO, "grounded.salary_empty", query_count=len(queries))
        return None

    # Deduplicate by URL
    seen_urls: set[str] = set()
    deduped = []
    for r in all_results:
        if r.url and r.url in seen_urls:
            continue
        if r.url:
            seen_urls.add(r.url)
        deduped.append(r)

    context = format_snippets_for_llm(deduped[:12])
    user = (
        f"Start role: {start_role}\n"
        f"Target role: {target_role}\n"
        f"Industry: {industry or 'Technology'}\n\n"
        f"Search snippets:\n{context}"
    )

    chat = get_chat_provider()
    text = await chat.complete(
        [
            {"role": "system", "content": _EXTRACT_SYSTEM},
            {"role": "user", "content": user},
        ],
        temperature=0.1,
    )
    raw = extract_json_object(text)
    start = _parse_role(raw.get("start_role"))
    target = _parse_role(raw.get("target_role"))
    conf = float(raw.get("data_confidence_score") or 0.65)

    facts = GroundedSalaryFacts(
        start_role=start,
        target_role=target,
        source_urls=list(dict.fromkeys(all_urls))[:20],
        data_confidence_score=min(1.0, max(0.35, conf)),
        search_query_count=len(queries),
    )
    emit_json(
        log,
        logging.INFO,
        "grounded.salary_completed",
        duration_ms=round((time.perf_counter() - t0) * 1000, 2),
        source_url_count=len(facts.source_urls),
        has_start=start is not None,
        has_target=target is not None,
    )
    return facts
