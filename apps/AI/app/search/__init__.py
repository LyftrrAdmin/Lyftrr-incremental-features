"""Pluggable web search for grounded LLM pipelines."""

from .base import SearchRateLimitError, SearchResult, WebSearchProvider
from .factory import get_web_search_provider

__all__ = [
    "SearchRateLimitError",
    "SearchResult",
    "WebSearchProvider",
    "get_web_search_provider",
]
