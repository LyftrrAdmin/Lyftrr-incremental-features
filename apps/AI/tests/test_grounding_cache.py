"""Realism and reflexion must not each pay for the same searches.

aspiration_realism_llm._grounding_for calls trajectory_reflexion's
_gather_target_role_grounding directly, and reflexion calls it again itself:
same function, same queries, same canonical title. search/factory.py's
lru_cache caches the provider OBJECT, not results, so both run.
"""

import asyncio

import pytest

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
    release = asyncio.Event()

    async def fetch() -> str:
        calls.append(1)
        await release.wait()
        return "SNIPPETS"

    with new_request_scope():
        task_a = asyncio.create_task(cached_role_grounding("EM", "", fetch=fetch))
        task_b = asyncio.create_task(cached_role_grounding("EM", "", fetch=fetch))
        await asyncio.sleep(0)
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
