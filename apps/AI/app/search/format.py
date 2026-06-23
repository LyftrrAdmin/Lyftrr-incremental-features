"""Format search results for LLM consumption."""

from __future__ import annotations

from .base import SearchResult


def format_snippets_for_llm(results: list[SearchResult]) -> str:
    """Numbered snippets with URLs for prompt injection."""
    if not results:
        return "(no web search results)"
    lines: list[str] = []
    for i, item in enumerate(results, start=1):
        title = (item.title or "Untitled").strip()
        url = (item.url or "").strip()
        snippet = (item.snippet or "").strip()
        lines.append(f"[{i}] {title}\nURL: {url}\n{snippet}")
    return "\n\n".join(lines)
