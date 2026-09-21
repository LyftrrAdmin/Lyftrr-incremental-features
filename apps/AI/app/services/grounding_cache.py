"""Fetch a target role's web grounding at most once.

Two callers ground the SAME canonical title on the same request:
``aspiration_realism_llm._grounding_for`` calls
``trajectory_reflexion._gather_target_role_grounding`` directly, and reflexion
calls it again itself. ``search/factory.py``'s ``lru_cache`` caches the provider
OBJECT, not results, so both sets of searches go out.

This module holds the "at most once" contract. Task 2 adds a Redis layer inside
``cached_role_grounding``; the request-scoped memo stays in front of it, because
the memo is the half that still works when Redis is down -- which is exactly when
doubling search volume hurts most.
"""

from __future__ import annotations

import asyncio
import contextvars
import hashlib
import logging
from contextlib import contextmanager
from typing import Awaitable, Callable, Dict, Iterator, Optional

import redis.asyncio as aioredis

from ..config import get_settings
from ..observability import emit_json
from ..redis_client import get_shared_client

log = logging.getLogger("app.grounding_cache")

KEY_PREFIX = "lyftrr:ground:"
KEY_VERSION = "v1"


async def _client() -> aioredis.Redis:
    """Thin indirection over the shared client.

    Kept as a module-level seam (rather than calling ``get_shared_client``
    directly at each call site) so tests can monkeypatch ``gc._client`` to a
    fake, exactly as they did before this module shared its client with
    ``derivation/cache.py``.
    """
    return await get_shared_client()


async def _redis_get(key: str) -> Optional[str]:
    try:
        client = await _client()
        return await client.get(key)
    except Exception as exc:
        emit_json(log, logging.WARNING, "grounding.cache_read_failed", key=key, error=str(exc))
        return None


async def _redis_set(key: str, value: str, *, ttl: int) -> None:
    try:
        client = await _client()
        await client.set(key, value, ex=ttl)
    except Exception as exc:
        emit_json(log, logging.WARNING, "grounding.cache_write_failed", key=key, error=str(exc))


async def _through_redis(key: str, *, fetch: Callable[[], Awaitable[str]]) -> str:
    cfg = get_settings()
    if not cfg.grounding_cache_enabled:
        return await fetch()
    hit = await _redis_get(key)
    if hit:
        emit_json(log, logging.DEBUG, "grounding.cache_hit", key=key)
        return hit
    value = await fetch()
    if value:
        # Floored at 60s so a misconfigured TTL cannot cache-thrash. This
        # floor also means setting GROUNDING_CACHE_TTL_SECONDS=0 to disable
        # caching silently yields 60s caching instead -- use
        # grounding_cache_enabled (GROUNDING_CACHE_ENABLED) to actually
        # disable the cache.
        await _redis_set(key, value, ttl=max(60, int(cfg.grounding_cache_ttl_seconds)))
    return value


#: Per-request memo. ``None`` means "no request scope is open" -- callers
#: outside a request (scripts, Celery tasks) must still work, and must NOT
#: populate a process-global cache that never expires.
_scope: contextvars.ContextVar[Optional[Dict[str, "asyncio.Task[str]"]]] = contextvars.ContextVar(
    "grounding_scope", default=None
)


@contextmanager
def new_request_scope() -> Iterator[None]:
    """Install a fresh memo for the duration of one request.

    Tasks started inside the scope but still in flight when it exits have no
    consumer left -- their result can no longer reach anyone -- so they are
    cancelled here rather than left to run unowned. A task that is already
    done but failed (and nobody awaited it, e.g. because its only caller was
    cancelled first) has its exception retrieved so asyncio does not log
    "Task exception was never retrieved" at GC time.
    """
    scope: Dict[str, "asyncio.Task[str]"] = {}
    token = _scope.set(scope)
    try:
        yield
    finally:
        _scope.reset(token)
        for task in scope.values():
            if not task.done():
                task.cancel()
            elif not task.cancelled():
                task.exception()


def grounding_cache_key(canonical_title: str, industry: str) -> str:
    """Key on the semantic unit, not on the generated query list.

    Keying on the queries would invalidate every entry the next time their
    phrasing is tuned, for no gain: the queries are a pure function of these
    two fields.
    """
    # Keyed on (primary title, industry) only -- callers also close over
    # ``aliases`` and ``target_role`` in their ``fetch`` closure, but those
    # are safe to omit from the key ONLY because every current caller derives
    # both from ``_resolved_target_titles(profile)`` on the same profile, so
    # two calls sharing a key always share aliases too. A future caller that
    # can produce different aliases for the same canonical title must widen
    # this key, or it will silently inherit whichever caller's aliases got
    # there first.
    unit = f"{(canonical_title or '').strip().casefold()}|{(industry or '').strip().casefold()}"
    digest = hashlib.sha256(unit.encode("utf-8")).hexdigest()[:16]
    return f"{KEY_PREFIX}{KEY_VERSION}:{digest}"


async def cached_role_grounding(
    canonical_title: str,
    industry: str,
    *,
    fetch: Callable[[], Awaitable[str]],
) -> str:
    """Return grounding for this role, calling ``fetch`` at most once per key."""
    key = grounding_cache_key(canonical_title, industry)
    scope = _scope.get()
    if scope is None:
        return await _through_redis(key, fetch=fetch)

    task = scope.get(key)
    if task is None:
        # A Task rather than the string: realism and reflexion can be in flight
        # concurrently, and the second must await the first rather than start a
        # second set of searches.
        task = asyncio.create_task(_through_redis(key, fetch=fetch))
        scope[key] = task
    else:
        emit_json(log, logging.DEBUG, "grounding.memo_hit", key=key)

    try:
        # shield so that one caller being cancelled does not cancel the fetch
        # the other caller is waiting on.
        value = await asyncio.shield(task)
    except Exception:
        scope.pop(key, None)
        raise

    if not value:
        # Never pin a failure for the rest of the request. '' is what the search
        # path returns when every query failed.
        scope.pop(key, None)
    return value
