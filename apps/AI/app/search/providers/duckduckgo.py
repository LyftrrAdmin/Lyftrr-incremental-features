"""DuckDuckGo search provider — no API key and no monthly query quota."""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from ..base import SearchRateLimitError, SearchResult

log = logging.getLogger("app.search.duckduckgo")

_MAX_ATTEMPTS = 4
_BACKOFF_SECONDS = (1.0, 2.0, 4.0)


def _is_rate_limit_error(exc: BaseException) -> bool:
    msg = str(exc).lower()
    return "ratelimit" in msg or "429" in msg or "too many" in msg


def _load_ddgs_class() -> type:
    """Resolve DDGS from ddgs (new) or duckduckgo_search (legacy package layout)."""
    try:
        from ddgs import DDGS
    except ImportError:
        try:
            from duckduckgo_search import DDGS
        except ImportError as exc:
            raise RuntimeError(
                "ddgs is required for WEB_SEARCH_PROVIDER=duckduckgo; "
                "pip install ddgs"
            ) from exc
    return DDGS


def _search_sync(query: str, max_results: int) -> list[dict[str, Any]]:
    DDGS = _load_ddgs_class()

    with DDGS() as ddgs:
        return list(ddgs.text(query, max_results=max_results))


class DuckDuckGoSearchProvider:
    async def search(self, query: str, *, max_results: int = 5) -> list[SearchResult]:
        q = (query or "").strip()
        if not q:
            return []

        limit = max(1, min(int(max_results), 10))
        last_exc: BaseException | None = None

        for attempt in range(_MAX_ATTEMPTS):
            try:
                raw_rows = await asyncio.to_thread(_search_sync, q, limit)
                break
            except Exception as exc:
                last_exc = exc
                if not _is_rate_limit_error(exc) or attempt >= _MAX_ATTEMPTS - 1:
                    if _is_rate_limit_error(exc):
                        raise SearchRateLimitError("DuckDuckGo rate limit exceeded") from exc
                    raise RuntimeError(f"DuckDuckGo search failed: {exc!s}") from exc
                delay = _BACKOFF_SECONDS[min(attempt, len(_BACKOFF_SECONDS) - 1)]
                log.warning(
                    "duckduckgo.rate_limited retry=%s delay_s=%s",
                    attempt + 1,
                    delay,
                )
                await asyncio.sleep(delay)
        else:
            if last_exc is not None:
                raise RuntimeError(f"DuckDuckGo search failed: {last_exc!s}") from last_exc
            raw_rows = []

        out: list[SearchResult] = []
        for row in raw_rows:
            if not isinstance(row, dict):
                continue
            out.append(
                SearchResult(
                    title=str(row.get("title") or ""),
                    url=str(row.get("href") or row.get("url") or ""),
                    snippet=str(row.get("body") or row.get("snippet") or ""),
                )
            )
        log.debug("duckduckgo.search query_len=%s result_count=%s", len(q), len(out))
        return out
