# Grounding De-duplication Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop paying twice for the same web-grounding searches on the trajectory path, first within a
request and then across requests.

**Architecture:** `aspiration_realism_llm._grounding_for` calls
`trajectory_reflexion._gather_target_role_grounding` directly â€” the same function, the same 2â€“4 Exa
queries, the same canonical title â€” and reflexion then calls it again itself. `search/factory.py`'s
`lru_cache` caches the *provider object*, not results, so both run. A new `grounding_cache` module adds
two layers: a request-scoped memo (Task 1) and a TTL'd Redis layer (Task 2). Pure subtraction â€” no new
LLM call, strictly fewer provider calls.

**Tech Stack:** Python 3.12, asyncio, `contextvars`, `redis.asyncio`, pytest + pytest-asyncio.

## Global Constraints

- **Branch:** `ai-hotfix`. Do not merge to `develop` or `main` without explicit instruction.
- **Scope is `apps/AI/`, `docs/`, `CLAUDE.md` only.** `apps/frontend`, `apps/backend` and `libs` must stay
  at **zero** changed files. Verify before every commit:
  ```
  git diff --name-only $(git merge-base develop HEAD)..HEAD | grep -E "^(apps/frontend|apps/backend|libs)/" | wc -l
  ```
  Expected output: `0`
- **Working directory for all commands:** `C:\Dev\Lyftrr\apps\AI`
- **Run tests through the starter script** â€” it resolves the interpreter and sets every required
  override:
  ```powershell
  cd C:\Dev\Lyftrr\apps\AI
  ./scripts/dev-test.ps1                              # whole suite, mocked
  ./scripts/dev-test.ps1 tests/test_x.py -v           # args pass through to pytest
  ./scripts/dev-test.ps1 -Live tests/test_x.py        # real providers, real money
  ```
  Why it exists, and why you should not hand-roll the commands:
  - **Providers.** `apps/AI/.env` sets `LLM_CHAT_PROVIDER=vertex` and pytest loads it, so a bare
    `pytest` makes **real billed Vertex calls** and takes ~13 minutes instead of ~25 seconds. Four
    overrides are needed, not three â€” `TRAJECTORY_REFLEXION_ENABLED=false` is separate because
    reflexion calls Exa, which the LLM mock does not intercept.
  - **Interpreter.** There is no venv committed to this repo and `python` on PATH lacks the
    dependencies. The script resolves one in order: `$env:LYFTRR_AI_PYTHON`, then `apps/AI/.venv`,
    then any Claude scratchpad venv on this machine (newest first), then `python`. It fails with
    instructions rather than running against the wrong interpreter. Set `LYFTRR_AI_PYTHON` to pin it.
- **Baseline test state: 6 pre-existing failures.** Record the exact pass count before you start and
  compare against your own measurement, not against a number written here. Do **not** fix the 6 â€” they pre-date this work (`test_bff_llm_fallback`,
  `test_bff_path_card_projection` Ã—2, `test_duckduckgo_provider`, `test_focus_curation`,
  `test_milestone_llm_fallback`). Your changes must not increase the count.
- **Every new AI setting must be declared on the pydantic `Settings` class** in `apps/AI/app/config.py`.
  `Settings` uses `extra="ignore"`, so an undeclared env key is silently ignored and the feature runs on
  its default. This has bitten three times, including a mock LLM provider reaching production.
- **Local Redis is NOT running.** That is deliberate and useful: it is the fail-soft path and Task 2
  Step 8 requires exercising it.
- **Do not tune a threshold or weaken a test to make a step pass.** If a measured result contradicts this
  plan, report the contradiction and stop.

---

## File Structure

| File | Responsibility | Task |
|---|---|---|
| `apps/AI/app/services/grounding_cache.py` | *create* â€” request-scoped memo (T1), then Redis + TTL (T2). Single responsibility: "fetch this role's grounding at most once." | 1, 2 |
| `apps/AI/tests/test_grounding_cache.py` | *create* â€” unit tests for both layers | 1, 2 |
| `apps/AI/app/services/trajectory_reflexion.py` | `_gather_target_role_grounding` routes through the cache; its signature and return contract are unchanged | 1 |
| `apps/AI/app/services/bff_trajectory_catalog.py` | open the request scope around `generate_paths_payload_for_profile` | 1 |
| `apps/AI/app/config.py` | `grounding_cache_enabled`, `grounding_cache_ttl_seconds` | 2 |
| `CLAUDE.md` | document `lyftrr:ground:*` under hard rule 8 | 3 |

---

## Task 1: Fetch a role's grounding at most once per request

**Why:** Measured across the 18-run scenario exercise: **113 Exa searches**. S6 â€” the *easiest* scenario,
both legs resolved, no reality check â€” used **43 of them**. A request-scoped memo removes the duplicate
with no infrastructure and no staleness risk, and unlike the Redis layer it still works when Redis is
down, which is exactly when you least want double the search volume.

**Files:**
- Create: `apps/AI/app/services/grounding_cache.py`
- Create: `apps/AI/tests/test_grounding_cache.py`
- Modify: `apps/AI/app/services/trajectory_reflexion.py` (`_gather_target_role_grounding`, line ~834)
- Modify: `apps/AI/app/services/bff_trajectory_catalog.py` (`generate_paths_payload_for_profile`, line ~2592)

**Interfaces:**
- Produces:
  - `new_request_scope() -> ContextManager[None]` â€” installs a fresh per-request memo.
  - `async cached_role_grounding(canonical_title: str, industry: str, *, fetch: Callable[[], Awaitable[str]]) -> str`
  - `grounding_cache_key(canonical_title: str, industry: str) -> str`
- Task 2 consumes all three unchanged and inserts a Redis layer *inside* `cached_role_grounding`.

- [ ] **Step 1: Write the failing tests**

Create `apps/AI/tests/test_grounding_cache.py`:

```python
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
```

- [ ] **Step 2: Run the tests to verify they fail**

```powershell
cd C:\Dev\Lyftrr\apps\AI
$env:LLM_CHAT_PROVIDER="mock"; $env:LLM_EMBEDDING_PROVIDER="mock"; $env:LLM_TRACING_ENABLED="false"
./scripts/dev-test.ps1 tests/test_grounding_cache.py -v -p no:randomly
```

Expected: collection error â€” `ModuleNotFoundError: No module named 'app.services.grounding_cache'`

- [ ] **Step 3: Write the implementation**

Create `apps/AI/app/services/grounding_cache.py`:

```python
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

log = logging.getLogger("app.grounding_cache")

KEY_PREFIX = "lyftrr:ground:"
KEY_VERSION = "v1"

#: Per-request memo. ``None`` means "no request scope is open" -- callers
#: outside a request (scripts, Celery tasks) must still work, and must NOT
#: populate a process-global cache that never expires.
_scope: contextvars.ContextVar[Optional[Dict[str, "asyncio.Task[str]"]]] = contextvars.ContextVar(
    "grounding_scope", default=None
)


@contextmanager
def new_request_scope() -> Iterator[None]:
    """Install a fresh memo for the duration of one request."""
    token = _scope.set({})
    try:
        yield
    finally:
        _scope.reset(token)


def grounding_cache_key(canonical_title: str, industry: str) -> str:
    """Key on the semantic unit, not on the generated query list.

    Keying on the queries would invalidate every entry the next time their
    phrasing is tuned, for no gain: the queries are a pure function of these
    two fields.
    """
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
        return await fetch()

    task = scope.get(key)
    if task is None:
        # A Task rather than the string: realism and reflexion can be in flight
        # concurrently, and the second must await the first rather than start a
        # second set of searches.
        task = asyncio.create_task(fetch())
        scope[key] = task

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
```

- [ ] **Step 4: Run the tests to verify they pass**

```powershell
./scripts/dev-test.ps1 tests/test_grounding_cache.py -v -p no:randomly
```

Expected: all tests in the file pass.

- [ ] **Step 5: Route `_gather_target_role_grounding` through the cache**

In `apps/AI/app/services/trajectory_reflexion.py`, add to the imports:

```python
from .grounding_cache import cached_role_grounding
```

Then rename the existing function body to a private inner coroutine and wrap it. The signature and
return contract of `_gather_target_role_grounding` are **unchanged**, so `_grounding_for` in
`aspiration_realism_llm.py` needs no edit:

```python
async def _gather_target_role_grounding(
    target_role: str,
    industry: str,
    *,
    canonical_title: str = "",
    aliases: Sequence[str] = (),
) -> str:
    """Run 2-4 searches concurrently and return formatted snippets, or ''.

    Routed through ``grounding_cache`` so that realism and this module do not
    each pay for the same queries -- they call this with the same canonical
    title on the same request.

    (keep the rest of the existing docstring here verbatim)
    """

    async def _fetch() -> str:
        return await _gather_target_role_grounding_uncached(
            target_role,
            industry,
            canonical_title=canonical_title,
            aliases=aliases,
        )

    return await cached_role_grounding(
        (canonical_title or "").strip() or target_role,
        industry,
        fetch=_fetch,
    )


async def _gather_target_role_grounding_uncached(
    target_role: str,
    industry: str,
    *,
    canonical_title: str = "",
    aliases: Sequence[str] = (),
) -> str:
    # <-- the ENTIRE existing body moves here unchanged, starting at
    #     `provider = get_reflexion_search_provider()` and ending at
    #     `return format_snippets_for_llm(deduped[:8])`
```

Note the cache key uses the same `primary` expression the queries are built from
(`canonical_title or target_role`), so two callers that resolve to the same primary share an entry.

- [ ] **Step 6: Open the request scope**

In `apps/AI/app/services/bff_trajectory_catalog.py`, add to the imports:

```python
from .grounding_cache import new_request_scope
```

Wrap the body of `generate_paths_payload_for_profile` (line ~2592) â€” this is the single entry point
that covers both the realism call and the reflexion pass:

```python
async def generate_paths_payload_for_profile(
    profile: ProfileFields,
) -> Dict[str, Any]:
    """...(existing docstring unchanged)..."""
    with new_request_scope():
        # <-- existing body, indented one level
```

- [ ] **Step 7: Run the full suite**

```powershell
$env:TRAJECTORY_REFLEXION_ENABLED="false"
./scripts/dev-test.ps1 -q -p no:randomly
```

Expected: the same 6 failures named in Global Constraints and no others. Do not assert on the pass
count â€” it moves whenever anyone adds a test, and a stale number invites someone to "fix" a healthy
suite to match the plan.
If any *other* test fails, stop and report it; do not adjust the test.

- [ ] **Step 8: Measure it live and report the numbers**

Run one live scenario where realism **and** reflexion both fire, with real providers, counting Exa
searches. Do **not** set the mock overrides for this step.

```powershell
cd C:\Dev\Lyftrr\apps\AI
& $python scripts/probes/probe_s3_realism.py
```

Count searches by patching `app.search.factory.get_reflexion_search_provider`'s returned provider with
a counting wrapper that increments on every `.search(...)` call.

**Do not use `git stash` to get the "before" number.** Get the A/B from the module's own documented
behaviour instead: `cached_role_grounding` calls `fetch` directly when no scope is open, which is
exactly the pre-change path. So:

- **before** = run with the `new_request_scope()` wrapper in `generate_paths_payload_for_profile`
  temporarily commented out (no scope open â†’ every caller fetches)
- **after** = run with it in place

Restore the line immediately after measuring, and confirm with `git diff` that nothing else moved.

**Report both numbers.** The expected shape is roughly halved on a request where both callers fire. If
it is not halved, say so and stop â€” do not adjust anything to reach the expected number.

- [ ] **Step 9: Commit**

```bash
git add apps/AI/app/services/grounding_cache.py apps/AI/tests/test_grounding_cache.py \
        apps/AI/app/services/trajectory_reflexion.py apps/AI/app/services/bff_trajectory_catalog.py
git commit -m "perf(trajectory): search a role's grounding once per request"
```

---

## Task 2: Reuse grounding across requests via Redis

**Why:** Task 1 removes the duplicate *within* a request. The same canonical titles recur *across*
Risers. `lyftrr-ai` and `lyftrr-ai-celery` are separate services on independently-scaled Cloud Run
instances, so an in-process cache would miss most of the time and go cold on every revision.

Redis rather than a Postgres table â€” deliberately the opposite of `aspiration_realism_verdict` (018). A
realism verdict is a judgement about a stable shape and must never flip on refresh, so it has no expiry.
Grounding snippets are web content and an *input* to a decision; they go stale, so the TTL is the point.

**Files:**
- Modify: `apps/AI/app/services/grounding_cache.py`
- Modify: `apps/AI/app/config.py`
- Modify: `apps/AI/tests/test_grounding_cache.py`

**Interfaces:**
- Consumes from Task 1: `cached_role_grounding`, `grounding_cache_key`, `new_request_scope` â€” all
  signatures unchanged.
- Produces: `Settings.grounding_cache_enabled: bool = True`,
  `Settings.grounding_cache_ttl_seconds: int = 604800` (7 days).
- Lookup order becomes: memo â†’ Redis â†’ `fetch`.

- [ ] **Step 1: Add the settings**

In `apps/AI/app/config.py`, immediately after `role_resolution_min_skill_discrimination`:

```python
    # Web grounding for a target role is fetched by BOTH the realism decider and
    # the reflexion judge, with the same queries on the same canonical title.
    # Redis rather than a table -- the opposite of aspiration_realism_verdict
    # (018) and for the opposite reason: a verdict is a judgement about a stable
    # shape and must never flip on refresh, while snippets are web content that
    # goes stale. The TTL is the point.
    grounding_cache_enabled: bool = True
    grounding_cache_ttl_seconds: int = 604800  # 7 days
```

- [ ] **Step 2: Write the failing tests**

Append to `apps/AI/tests/test_grounding_cache.py`:

```python
# --- Redis layer ---------------------------------------------------------


class FakeRedis:
    """Minimal async stand-in. ``fail_on`` forces the fail-soft paths."""

    def __init__(self, fail_on: set[str] | None = None) -> None:
        self.store: dict[str, str] = {}
        self.sets: list[tuple[str, str, int]] = []
        self.fail_on = fail_on or set()

    async def get(self, key: str) -> str | None:
        if "get" in self.fail_on:
            raise RuntimeError("redis down")
        return self.store.get(key)

    async def set(self, key: str, value: str, ex: int | None = None) -> None:
        if "set" in self.fail_on:
            raise RuntimeError("redis down")
        self.store[key] = value
        self.sets.append((key, value, ex or 0))


@pytest.fixture
def fake_redis(monkeypatch):
    from app.services import grounding_cache as gc

    client = FakeRedis()

    async def _client():
        return client

    monkeypatch.setattr(gc, "_client", _client)
    return client


@pytest.mark.asyncio
async def test_a_redis_hit_does_not_call_fetch(fake_redis) -> None:
    from app.services.grounding_cache import cached_role_grounding, grounding_cache_key

    fake_redis.store[grounding_cache_key("EM", "Tech")] = "CACHED"
    calls = []

    async def fetch() -> str:
        calls.append(1)
        return "FRESH"

    with new_request_scope():
        assert await cached_role_grounding("EM", "Tech", fetch=fetch) == "CACHED"
    assert calls == []


@pytest.mark.asyncio
async def test_a_miss_fetches_and_writes_with_the_configured_ttl(fake_redis) -> None:
    from app.config import get_settings
    from app.services.grounding_cache import cached_role_grounding

    async def fetch() -> str:
        return "FRESH"

    with new_request_scope():
        assert await cached_role_grounding("EM", "Tech", fetch=fetch) == "FRESH"

    assert len(fake_redis.sets) == 1
    _key, value, ttl = fake_redis.sets[0]
    assert value == "FRESH"
    assert ttl == get_settings().grounding_cache_ttl_seconds


@pytest.mark.asyncio
async def test_an_empty_result_is_never_written(fake_redis) -> None:
    from app.services.grounding_cache import cached_role_grounding

    async def fetch() -> str:
        return ""

    with new_request_scope():
        assert await cached_role_grounding("EM", "Tech", fetch=fetch) == ""
    assert fake_redis.sets == []


@pytest.mark.asyncio
async def test_a_read_failure_still_returns_a_correct_result(monkeypatch) -> None:
    """Redis being down costs latency, never correctness."""
    from app.services import grounding_cache as gc

    client = FakeRedis(fail_on={"get"})

    async def _client():
        return client

    monkeypatch.setattr(gc, "_client", _client)

    async def fetch() -> str:
        return "FRESH"

    with new_request_scope():
        assert await gc.cached_role_grounding("EM", "Tech", fetch=fetch) == "FRESH"


@pytest.mark.asyncio
async def test_a_write_failure_is_swallowed(monkeypatch) -> None:
    from app.services import grounding_cache as gc

    client = FakeRedis(fail_on={"set"})

    async def _client():
        return client

    monkeypatch.setattr(gc, "_client", _client)

    async def fetch() -> str:
        return "FRESH"

    with new_request_scope():
        assert await gc.cached_role_grounding("EM", "Tech", fetch=fetch) == "FRESH"


@pytest.mark.asyncio
async def test_no_client_at_all_still_returns_a_result(monkeypatch) -> None:
    """There is no Redis in local dev. The path must not raise."""
    from app.services import grounding_cache as gc

    async def _client():
        raise RuntimeError("Error 11001 connecting to redis:6379")

    monkeypatch.setattr(gc, "_client", _client)

    async def fetch() -> str:
        return "FRESH"

    with new_request_scope():
        assert await gc.cached_role_grounding("EM", "Tech", fetch=fetch) == "FRESH"


@pytest.mark.asyncio
async def test_disabling_the_cache_bypasses_redis_but_keeps_the_memo(fake_redis, monkeypatch) -> None:
    from app.services import grounding_cache as gc
    from app.config import get_settings

    get_settings.cache_clear()
    monkeypatch.setenv("GROUNDING_CACHE_ENABLED", "false")
    get_settings.cache_clear()
    try:
        calls = []

        async def fetch() -> str:
            calls.append(1)
            return "FRESH"

        with new_request_scope():
            await gc.cached_role_grounding("EM", "Tech", fetch=fetch)
            await gc.cached_role_grounding("EM", "Tech", fetch=fetch)

        assert len(calls) == 1, "the request memo must still collapse the duplicate"
        assert fake_redis.sets == [], "redis must not be touched when disabled"
    finally:
        monkeypatch.delenv("GROUNDING_CACHE_ENABLED", raising=False)
        get_settings.cache_clear()
```

- [ ] **Step 3: Run the tests to verify they fail**

```powershell
./scripts/dev-test.ps1 tests/test_grounding_cache.py -v -p no:randomly
```

Expected: the 7 new tests fail with `AttributeError: module 'app.services.grounding_cache' has no attribute '_client'`

- [ ] **Step 4: Implement the Redis layer**

> **Corrected after review.** This step originally (a) told you to paste `_redis_url()`/`_client()`
> from `app/derivation/cache.py` and (b) logged cache failures at `DEBUG`. Both were wrong and were
> overridden. Use `app/redis_client.py`'s shared client â€” a second module-global pool against the same
> Redis means any later change to TLS, timeouts or pool size has two homes. And log read/write failures
> at **WARNING**, not DEBUG: Cloud Run runs above DEBUG, so an unreachable Redis would be invisible
> while every lookup fell through to live web search on both consumers, for every Riser, indefinitely.
> `grounding.cache_hit` belongs at DEBUG â€” a healthy cache must not be the noisiest thing in the log.
>
> If you refactor the client seam, note that `tests/test_grounding_cache.py` patches `_client` as
> resolved *inside* `grounding_cache`. Replacing that with a direct import silently stops the fake
> intercepting, and because the code is fail-soft the tests still PASS while testing nothing.

In `apps/AI/app/services/grounding_cache.py`, add the imports and a thin `_client()` that delegates to
the shared helper in `app/redis_client.py` (which follows `app/derivation/cache.py`'s original pattern:
`REDIS_URL` env override falling back to `get_settings().redis_url`, lazy
`aioredis.from_url(..., decode_responses=True)`, module-global singleton):

```python
from ..config import get_settings
from ..observability import emit_json
from ..redis_client import get_shared_client
```

```python
async def _client():
    """Indirection kept ON PURPOSE -- do not inline this.

    tests/test_grounding_cache.py patches this name as resolved INSIDE this
    module. Calling get_shared_client() directly from _redis_get/_redis_set
    would stop the fake intercepting, and because the code below is fail-soft
    the tests would keep PASSING while silently exercising a real Redis.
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
        await _redis_set(key, value, ttl=max(60, int(cfg.grounding_cache_ttl_seconds)))
    return value
```

Then change the two `fetch()` call sites inside `cached_role_grounding` to go through Redis:

```python
    scope = _scope.get()
    if scope is None:
        return await _through_redis(key, fetch=fetch)

    task = scope.get(key)
    if task is None:
        task = asyncio.create_task(_through_redis(key, fetch=fetch))
        scope[key] = task
```

- [ ] **Step 5: Run the tests to verify they pass**

```powershell
./scripts/dev-test.ps1 tests/test_grounding_cache.py -v -p no:randomly
```

Expected: all tests in the file pass.

- [ ] **Step 6: Run the full suite**

```powershell
$env:TRAJECTORY_REFLEXION_ENABLED="false"
./scripts/dev-test.ps1 -q -p no:randomly
```

Expected: the same 6 failures named in Global Constraints and no others.

- [ ] **Step 7: Verify fail-soft against the real, absent local Redis**

Local Redis is not running, so this exercises the production failure path for real rather than through a
fake. Run a live scenario with real providers (no mock overrides):

```powershell
& $python scripts/probes/probe_s3_realism.py
```

Expected: completes with correct cards and reality check, and logs
`grounding.cache_read_failed` / `grounding.cache_write_failed` with
`Error 11001 connecting to redis:6379`. **No exception may escape.** Confirm the card output still reads
`50% Senior Software Engineer to Engineering Manager [BEST]` and `31% ... Chief Technology Officer`.

- [ ] **Step 8: Commit**

```bash
git add apps/AI/app/services/grounding_cache.py apps/AI/tests/test_grounding_cache.py apps/AI/app/config.py
git commit -m "perf(trajectory): cache role grounding in redis with a ttl"
```

---

## Task 3: Document the new Redis prefix

**Why:** `CLAUDE.md` hard rule 8 enumerates every cache prefix (`lyftrr:deriv:*`, `lyftrr:actions:*`,
`lyftrr:bars:*`, `lyftrr:ragjob:*`) precisely so nobody full-flushes Redis and so each prefix has a
documented "safe to delete?" answer. A prefix that is not listed there is one somebody will have to guess
about during an incident.

**Files:** Modify `CLAUDE.md` (hard rule 8).

- [ ] **Step 1: Edit hard rule 8**

Find the line beginning `8. Never full-flush Redis.` and add `lyftrr:ground:*` to the enumerated
prefixes:

```
8. Never full-flush Redis. Caches by prefix: `lyftrr:deriv:*` (milestone derivation, 30-day TTL), `lyftrr:actions:*`
   (action authoring), `lyftrr:bars:*` (questionnaire anchors â€” ~30s per skill to regenerate; keep), `lyftrr:ragjob:*`
   (job state; keep), `lyftrr:ground:*` (target-role web grounding, 7-day TTL â€” **safe to delete**: pure web content,
   losing it costs one round of Exa calls and nothing else).
   Delete by pattern with `SCAN` + `xargs -r`, count first.
```

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: document the lyftrr:ground:* cache prefix"
```

---

## Done criteria

- [ ] Full suite shows the same 6 failures named in Global Constraints and no others
- [ ] Task 1 Step 8's before/after Exa counts reported
- [ ] Live run completes with Redis absent, logging the failure rather than raising
- [ ] `git diff --name-only $(git merge-base develop HEAD)..HEAD | grep -E "^(apps/frontend|apps/backend|libs)/" | wc -l` â†’ `0`

**No migration and no deploy step.** This plan adds no table and no env var that must be set â€” both new
settings default to working behaviour. Nothing here needs to be enabled after deploy.
