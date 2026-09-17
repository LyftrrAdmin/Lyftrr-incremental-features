"""Exa neural search provider — used by the trajectory reflexion agent's
web-search tool. Requires EXA_API_KEY.

Exa's /search endpoint (with contents.highlights) returns query-relevant
excerpts rather than raw HTML/snippets, which is what makes it a good fit
for feeding an LLM tool call directly, unlike a plain SERP scrape.
``highlights`` (not ``text``) is Exa's own recommended default for
LLM-agent workflows -- it keeps token usage predictable, per
https://docs.exa.ai/reference/search-api-guide-for-coding-agents.
"""

from __future__ import annotations

import logging

import httpx

from ...config import get_settings
from ..base import SearchRateLimitError, SearchResult

log = logging.getLogger("app.search.exa")

_EXA_SEARCH_URL = "https://api.exa.ai/search"


class ExaSearchProvider:
    async def search(self, query: str, *, max_results: int = 5) -> list[SearchResult]:
        settings = get_settings()
        api_key = (settings.exa_api_key or "").strip()
        if not api_key:
            raise ValueError("EXA_API_KEY is required when using the Exa search provider")

        q = (query or "").strip()
        if not q:
            return []

        limit = max(1, min(int(max_results), 20))
        payload = {
            "query": q,
            "type": "auto",
            "numResults": limit,
            "contents": {"highlights": True},
        }
        headers = {"x-api-key": api_key, "Content-Type": "application/json"}

        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.post(_EXA_SEARCH_URL, json=payload, headers=headers)
        except httpx.HTTPError as exc:
            raise RuntimeError(f"Exa request failed: {exc!s}") from exc

        if resp.status_code == 429:
            raise SearchRateLimitError("Exa rate limit exceeded")
        if resp.status_code >= 400:
            raise RuntimeError(f"Exa HTTP {resp.status_code}: {resp.text[:200]}")

        data = resp.json()
        raw_results = data.get("results") if isinstance(data, dict) else None
        out: list[SearchResult] = []
        if not isinstance(raw_results, list):
            return out
        for row in raw_results[:limit]:
            if not isinstance(row, dict):
                continue
            highlights = row.get("highlights")
            if isinstance(highlights, list) and highlights:
                snippet = " ... ".join(str(h) for h in highlights if h)
            else:
                # Fall back gracefully if a future/alternate config on this
                # key returns text/summary instead of highlights.
                snippet = str(row.get("text") or row.get("summary") or "")
            out.append(
                SearchResult(
                    title=str(row.get("title") or ""),
                    url=str(row.get("url") or ""),
                    snippet=snippet,
                    score=(
                        float(row["score"])
                        if isinstance(row.get("score"), (int, float))
                        else None
                    ),
                )
            )
        log.debug("exa.search query_len=%s result_count=%s", len(q), len(out))
        return out
