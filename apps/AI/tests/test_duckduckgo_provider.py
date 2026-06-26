"""Tests for DuckDuckGo search provider."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.search.providers.duckduckgo import DuckDuckGoSearchProvider, _load_ddgs_class


def test_load_ddgs_class_resolves_ddgs_package() -> None:
    """Primary web search dependency is the ddgs PyPI package."""
    ddgs_cls = _load_ddgs_class()
    assert ddgs_cls.__name__ == "DDGS"


@pytest.mark.asyncio
async def test_duckduckgo_maps_results() -> None:
    with patch(
        "app.search.providers.duckduckgo.asyncio.to_thread",
        new=AsyncMock(
            return_value=[
                {
                    "title": "Python jobs",
                    "href": "https://example.com/jobs",
                    "body": "Remote Python roles",
                }
            ]
        ),
    ):
        provider = DuckDuckGoSearchProvider()
        results = await provider.search("python jobs remote", max_results=3)

    assert len(results) == 1
    assert results[0].url == "https://example.com/jobs"
    assert "Python" in results[0].title
