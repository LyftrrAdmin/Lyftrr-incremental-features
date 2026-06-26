"""SearXNG meta-search provider — self-hosted, no monthly query cap."""

from __future__ import annotations

import logging
from urllib.parse import urljoin

import httpx

from ...config import get_settings
from ..base import SearchRateLimitError, SearchResult

log = logging.getLogger("app.search.searxng")


class SearxngSearchProvider:
    async def search(self, query: str, *, max_results: int = 5) -> list[SearchResult]:
        settings = get_settings()
        base = (settings.searxng_base_url or "").strip().rstrip("/")
        if not base:
            raise ValueError("SEARXNG_BASE_URL is required when WEB_SEARCH_PROVIDER=searxng")

        q = (query or "").strip()
        if not q:
            return []

        limit = max(1, min(int(max_results), 20))
        url = urljoin(f"{base}/", "search")
        params = {"q": q, "format": "json", "language": "en"}

        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.get(url, params=params)
        except httpx.HTTPError as exc:
            raise RuntimeError(f"SearXNG request failed: {exc!s}") from exc

        if resp.status_code == 429:
            raise SearchRateLimitError("SearXNG rate limit exceeded")
        if resp.status_code >= 400:
            raise RuntimeError(f"SearXNG HTTP {resp.status_code}: {resp.text[:200]}")

        data = resp.json()
        raw_results = data.get("results") if isinstance(data, dict) else []
        out: list[SearchResult] = []
        if not isinstance(raw_results, list):
            return out
        for row in raw_results[:limit]:
            if not isinstance(row, dict):
                continue
            out.append(
                SearchResult(
                    title=str(row.get("title") or ""),
                    url=str(row.get("url") or ""),
                    snippet=str(row.get("content") or row.get("snippet") or ""),
                )
            )
        log.debug("searxng.search query_len=%s result_count=%s", len(q), len(out))
        return out
