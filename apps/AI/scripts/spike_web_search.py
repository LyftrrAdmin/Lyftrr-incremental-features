#!/usr/bin/env python3
"""Smoke-test configured web search provider."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

_AI_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(_AI_ROOT))

from app.config import get_settings
from app.search.factory import get_web_search_provider


async def main() -> None:
    settings = get_settings()
    if not settings.web_search_enabled:
        print("WEB_SEARCH_ENABLED is false — set WEB_SEARCH_ENABLED=true in .env")
        sys.exit(1)
    provider = get_web_search_provider()
    if provider is None:
        print(
            "No web search provider configured — check WEB_SEARCH_PROVIDER "
            "(duckduckgo or searxng)"
        )
        sys.exit(1)

    query = "SDE2 software engineer salary Bangalore India 2026 LPA"
    print(f"Provider: {settings.web_search_provider}")
    print(f"Query: {query}")
    results = await provider.search(query, max_results=3)
    if not results:
        print("No results returned")
        sys.exit(1)
    for i, row in enumerate(results, start=1):
        print(f"\n[{i}] {row.title}")
        print(f"    {row.url}")
        snippet = row.snippet[:200] + ("..." if len(row.snippet) > 200 else "")
        print(f"    {snippet}")


if __name__ == "__main__":
    asyncio.run(main())
