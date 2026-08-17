"""Grounded salary searches should run concurrently."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from app.grounding.salary_facts import gather_grounded_salary_facts
from app.search.base import SearchResult


@pytest.mark.asyncio
async def test_salary_searches_run_in_parallel() -> None:
    in_flight = 0
    max_in_flight = 0
    started = asyncio.Event()

    async def slow_search(_query: str, *, max_results: int = 5) -> list[SearchResult]:
        nonlocal in_flight, max_in_flight
        in_flight += 1
        max_in_flight = max(max_in_flight, in_flight)
        if in_flight >= 2:
            started.set()
        await asyncio.sleep(0.05)
        in_flight -= 1
        return [
            SearchResult(
                title="Salary",
                url="https://example.com",
                snippet="SDE-1 20 LPA Bangalore",
            )
        ]

    settings = type(
        "S",
        (),
        {"trajectory_grounded_salary_enabled": True},
    )()

    with patch(
        "app.grounding.salary_facts.get_settings",
        return_value=settings,
    ), patch(
        "app.grounding.salary_facts.get_web_search_provider",
        return_value=SimpleNamespace(search=slow_search),
    ), patch(
        "app.grounding.salary_facts.get_chat_provider",
    ) as mock_chat:
        mock_chat.return_value.complete = AsyncMock(
            return_value='{"start_role":{"role_title":"SDE-1","tier_1":{"min_inr":1500000,"max_inr":2500000,"median_inr":2000000}},"target_role":{"role_title":"Staff","tier_1":{"min_inr":4000000,"max_inr":6000000,"median_inr":5000000}},"data_confidence_score":0.7}'
        )
        await gather_grounded_salary_facts("SDE-1", "Staff Engineer", industry="Technology")

    assert max_in_flight >= 2
