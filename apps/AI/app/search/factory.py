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
    if provider == "exa":
        from .providers.exa import ExaSearchProvider

        return ExaSearchProvider()
    raise ValueError(
        f"Unsupported WEB_SEARCH_PROVIDER: {provider!r} "
        "(supported: duckduckgo, searxng, exa)"
    )


@lru_cache
def get_reflexion_search_provider() -> Optional[WebSearchProvider]:
    """Provider used specifically by the trajectory reflexion agent's
    web-search tool -- kept independent of ``get_web_search_provider()`` /
    ``WEB_SEARCH_PROVIDER`` so switching this doesn't affect the unrelated
    grounded-salary-extraction pipeline elsewhere in the app.
    """
    settings = get_settings()
    if not settings.trajectory_reflexion_enabled:
        return None
    provider = (settings.trajectory_reflexion_search_provider or "exa").strip().lower()
    if provider in ("none", "disabled", ""):
        return None
    if provider == "exa":
        from .providers.exa import ExaSearchProvider

        return ExaSearchProvider()
    if provider in ("duckduckgo", "ddg"):
        from .providers.duckduckgo import DuckDuckGoSearchProvider

        return DuckDuckGoSearchProvider()
    if provider == "searxng":
        from .providers.searxng import SearxngSearchProvider

        return SearxngSearchProvider()
    raise ValueError(
        f"Unsupported TRAJECTORY_REFLEXION_SEARCH_PROVIDER: {provider!r} "
        "(supported: exa, duckduckgo, searxng)"
    )


def clear_web_search_provider_cache() -> None:
    get_web_search_provider.cache_clear()
    get_reflexion_search_provider.cache_clear()
