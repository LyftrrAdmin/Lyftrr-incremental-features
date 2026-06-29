"""Web search provider protocol and shared types."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol, runtime_checkable


class SearchRateLimitError(RuntimeError):
    """Raised when the search provider returns HTTP 429 or quota exceeded."""


@dataclass(frozen=True)
class SearchResult:
    title: str
    url: str
    snippet: str
    score: float | None = None


@runtime_checkable
class WebSearchProvider(Protocol):
    async def search(self, query: str, *, max_results: int = 5) -> list[SearchResult]:
        """Run a web search and return normalized snippets."""
