"""Resolve configured web search provider."""

from __future__ import annotations

from functools import lru_cache
from typing import Optional

from ..config import get_settings
from .base import WebSearchProvider


@lru_cache
def get_web_search_provider() -> Optional[WebSearchProvider]:
    """Return the configured provider, or None when search is disabled."""
    settings = get_settings()
    if not settings.web_search_enabled:
        return None
    provider = (settings.web_search_provider or "duckduckgo").strip().lower()
    if provider in ("none", "disabled", ""):
        return None
    if provider in ("duckduckgo", "ddg"):
        from .providers.duckduckgo import DuckDuckGoSearchProvider

        return DuckDuckGoSearchProvider()
    if provider == "searxng":
        from .providers.searxng import SearxngSearchProvider

        return SearxngSearchProvider()
    raise ValueError(
        f"Unsupported WEB_SEARCH_PROVIDER: {provider!r} "
        "(supported: duckduckgo, searxng)"
    )


def clear_web_search_provider_cache() -> None:
    get_web_search_provider.cache_clear()
