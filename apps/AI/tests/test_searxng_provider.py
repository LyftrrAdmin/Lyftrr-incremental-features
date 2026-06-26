"""Tests for SearXNG search provider."""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.search.providers.searxng import SearxngSearchProvider


@pytest.mark.asyncio
async def test_searxng_maps_results() -> None:
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "results": [
            {
                "title": "SDE2 Salary",
                "url": "https://example.com/salary",
                "content": "24-40 LPA in Bangalore",
            }
        ]
    }

    mock_client = AsyncMock()
    mock_client.get = AsyncMock(return_value=mock_resp)
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=None)

    with patch("app.search.providers.searxng.get_settings") as mock_settings:
        mock_settings.return_value.searxng_base_url = "http://127.0.0.1:8080"
        with patch("app.search.providers.searxng.httpx.AsyncClient", return_value=mock_client):
            provider = SearxngSearchProvider()
            results = await provider.search("SDE2 salary Bangalore", max_results=3)

    assert len(results) == 1
    assert results[0].url == "https://example.com/salary"
    assert "LPA" in results[0].snippet
