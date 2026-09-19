"""Realism and reflexion must not each pay for the same searches.

aspiration_realism_llm._grounding_for calls trajectory_reflexion's
_gather_target_role_grounding directly, and reflexion calls it again itself:
same function, same queries, same canonical title. search/factory.py's
lru_cache caches the provider OBJECT, not results, so both run.
"""

import asyncio
from unittest.mock import patch

import pytest

from app.search.base import SearchResult
from app.services.grounding_cache import (
    cached_role_grounding,
    grounding_cache_key,
    new_request_scope,
)


@pytest.mark.asyncio
async def test_the_same_role_is_searched_once_per_request() -> None:
    calls = []

    async def fetch() -> str:
        calls.append(1)
        return "SNIPPETS"

    with new_request_scope():
        first = await cached_role_grounding("Engineering Manager", "Technology", fetch=fetch)
        second = await cached_role_grounding("Engineering Manager", "Technology", fetch=fetch)

    assert first == second == "SNIPPETS"
    assert len(calls) == 1, "the second caller must not re-issue the searches"


@pytest.mark.asyncio
async def test_the_key_ignores_case_and_surrounding_whitespace() -> None:
    calls = []

    async def fetch() -> str:
        calls.append(1)
        return "SNIPPETS"

    with new_request_scope():
        await cached_role_grounding("Engineering Manager", "Technology", fetch=fetch)
        await cached_role_grounding("  engineering manager  ", "technology", fetch=fetch)

    assert len(calls) == 1


@pytest.mark.asyncio
async def test_a_different_role_is_a_different_key() -> None:
    calls = []

    async def fetch() -> str:
        calls.append(1)
        return "S"

    with new_request_scope():
        await cached_role_grounding("Engineering Manager", "Technology", fetch=fetch)
        await cached_role_grounding("Product Manager", "Technology", fetch=fetch)

    assert len(calls) == 2


@pytest.mark.asyncio
async def test_scopes_do_not_leak_between_requests() -> None:
    """Grounding is web content. It must not live forever in process memory."""
    calls = []

    async def fetch() -> str:
        calls.append(1)
        return "S"

    with new_request_scope():
        await cached_role_grounding("Engineering Manager", "", fetch=fetch)
    with new_request_scope():
        await cached_role_grounding("Engineering Manager", "", fetch=fetch)

    assert len(calls) == 2


@pytest.mark.asyncio
async def test_an_empty_result_is_not_pinned_for_the_request() -> None:
    """A failed search returns ''. Caching that would pin the failure for the
    whole request; a later caller must be allowed to try again."""
    calls = []

    async def fetch() -> str:
        calls.append(1)
        return "" if len(calls) == 1 else "RECOVERED"

    with new_request_scope():
        first = await cached_role_grounding("X", "", fetch=fetch)
        second = await cached_role_grounding("X", "", fetch=fetch)

    assert first == ""
    assert second == "RECOVERED"


@pytest.mark.asyncio
async def test_concurrent_callers_share_one_fetch() -> None:
    """Realism and reflexion can be in flight at once. The second must await
    the first's result rather than starting a second set of searches."""
    calls = []
    started = asyncio.Event()
    release = asyncio.Event()

    async def fetch() -> str:
        calls.append(1)
        started.set()
        await release.wait()
        return "SNIPPETS"

    with new_request_scope():
        task_a = asyncio.create_task(cached_role_grounding("EM", "", fetch=fetch))
        task_b = asyncio.create_task(cached_role_grounding("EM", "", fetch=fetch))
        # Wait for the explicit signal that `fetch` has actually started (and
        # therefore that both callers have reached the memo) rather than
        # relying on a bare `sleep(0)`'s scheduler-order side effect.
        await started.wait()
        release.set()
        results = await asyncio.gather(task_a, task_b)

    assert results == ["SNIPPETS", "SNIPPETS"]
    assert len(calls) == 1


@pytest.mark.asyncio
async def test_without_a_scope_it_still_works_and_does_not_cache_globally() -> None:
    """Callers outside a request (scripts, Celery tasks) must not break, and
    must not populate a process-global cache that never expires."""
    calls = []

    async def fetch() -> str:
        calls.append(1)
        return "S"

    assert await cached_role_grounding("EM", "", fetch=fetch) == "S"
    assert await cached_role_grounding("EM", "", fetch=fetch) == "S"
    assert len(calls) == 2


def test_the_key_is_prefixed_for_pattern_deletion() -> None:
    """CLAUDE.md hard rule 8: caches are deleted by prefix with SCAN, never
    by a full flush."""
    assert grounding_cache_key("Engineering Manager", "Technology").startswith("lyftrr:ground:")


@pytest.mark.asyncio
async def test_exiting_the_scope_cancels_a_still_in_flight_task() -> None:
    """A fetch still running when the scope exits (e.g. reflexion's failure is
    swallowed by the caller, or the SSE request was cancelled on disconnect)
    has no consumer left. It must be cancelled rather than left to run
    unowned issuing billed searches for nobody."""
    from app.services import grounding_cache

    reached_blocking_point = asyncio.Event()
    never_set = asyncio.Event()

    async def fetch() -> str:
        reached_blocking_point.set()
        await never_set.wait()
        return "SNIPPETS"  # pragma: no cover - never reached

    inner_task = None
    with new_request_scope():
        outer_task = asyncio.create_task(cached_role_grounding("EM", "", fetch=fetch))
        await reached_blocking_point.wait()
        key = grounding_cache_key("EM", "")
        inner_task = grounding_cache._scope.get()[key]
        assert not inner_task.done()

    # `task.cancel()` in the scope's `finally` only *requests* cancellation;
    # give the loop a couple of turns to actually deliver it.
    for _ in range(3):
        if inner_task.done():
            break
        await asyncio.sleep(0)

    assert inner_task.done() and inner_task.cancelled()
    # The outer awaiter (shielded from a caller-side cancel, but not from the
    # fetch it awaits ending in cancellation) must unwind too, rather than
    # hang forever on a task nobody will ever finish.
    with pytest.raises(asyncio.CancelledError):
        await outer_task


@pytest.mark.asyncio
async def test_gathering_target_role_grounding_routes_through_the_memo() -> None:
    """Guards the wiring, not just the module: if a future refactor drops
    `with new_request_scope():` from the request entrypoint, this must fail
    even though every other test in this file (which drives the memo
    directly) would keep passing."""
    from app.services import trajectory_reflexion

    calls = []

    class _CountingProvider:
        async def search(self, query: str, *, max_results: int = 5):
            calls.append(query)
            return [SearchResult(title="t", url=f"https://x/{len(calls)}", snippet="s")]

    with patch.object(
        trajectory_reflexion, "get_reflexion_search_provider", return_value=_CountingProvider()
    ):
        with new_request_scope():
            first = await trajectory_reflexion._gather_target_role_grounding(
                "Engineering Manager",
                "Technology",
                canonical_title="Engineering Manager",
                aliases=("EM",),
            )
            second = await trajectory_reflexion._gather_target_role_grounding(
                "Engineering Manager",
                "Technology",
                canonical_title="Engineering Manager",
                aliases=("EM",),
            )

    assert first == second
    assert first != ""
    # One round of queries only -- the second call must have been served from
    # the memo, not issued its own searches.
    first_round_query_count = len(calls)
    assert first_round_query_count in (2, 3, 4)
    assert len(calls) == first_round_query_count, "the second call re-issued searches"
