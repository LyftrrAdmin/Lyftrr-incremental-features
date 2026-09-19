# Grounding de-duplication & role-resolution adjudication — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cut duplicated web-grounding calls on the trajectory path (the actual 429 exposure), then make
ambiguous role resolution an adjudicated decision instead of a coin flip decided by a 1.76-point margin.

**Architecture:** Two phases from [`role-resolution-adjudicator-spec.md`](./role-resolution-adjudicator-spec.md).
**Phase A** is pure subtraction — no new capability, no new LLM call, strictly fewer provider calls — and
ships independently. **Phase B** adds an LLM adjudicator that picks from a shortlist the deterministic
tiers produced, escalated to only on a genuine near-tie, cached by shape, with the deterministic pick as
the failure floor.

**Tech Stack:** Python 3.12, FastAPI, asyncpg, `redis.asyncio`, pydantic v2, pytest + pytest-asyncio,
Postgres 16 (raw SQL migrations in `infra/sql/`).

---

## Global Constraints

- **Branch:** `ai-hotfix`. Do not merge to `develop` or `main` without explicit instruction.
- **Scope is `apps/AI/`, `infra/sql/`, `docs/` only.** `apps/frontend`, `apps/backend` and `libs` must
  stay at **zero** changed files — the dev is merging AI components only. Verify before each commit:
  ```
  git diff --name-only $(git merge-base develop HEAD)..HEAD | grep -E "^(apps/frontend|apps/backend|libs)/" | wc -l
  ```
- **Working directory for all commands:** `C:\Dev\Lyftrr\apps\AI`.
- **Python interpreter** (there is no venv in the repo):
  ```
  C:\Users\varun\AppData\Local\Temp\claude\C--Dev-Lyftrr\19a5d600-cb31-4642-bac8-db7fb1525903\scratchpad\venv\Scripts\python.exe
  ```
- **Always set mock providers before running pytest.** `apps/AI/.env` sets `LLM_CHAT_PROVIDER=vertex`;
  without the overrides the suite makes **real billed Vertex calls** and takes ~13 minutes instead of ~20s.
  Reflexion uses a *separate* provider (Exa) that the LLM mock does not cover, hence the fourth override:
  ```
  $env:LLM_CHAT_PROVIDER="mock"; $env:LLM_EMBEDDING_PROVIDER="mock"
  $env:LLM_TRACING_ENABLED="false"; $env:TRAJECTORY_REFLEXION_ENABLED="false"
  ```
- **Baseline test state: 6 pre-existing failures, ~934 passing.** Record the exact number before you
  start. Do **not** fix the 6 — they pre-date this work. Your changes must not increase the count.
- **Next free migration number is `020`.** `infra/sql/` already contains duplicate `008_*`/`010_*`
  prefixes; do not add more collisions.
- **`apps/AI/docker-entrypoint.sh` applies `infra/sql` from a HARDCODED LIST.** Adding a file to that
  directory does nothing unless the script is edited too. This has silently swallowed migrations four
  times. Any new migration must be added to that list in the same commit.
- **Local Postgres** is the docker container `infra-postgres-1` at
  `postgresql://postgres:password@localhost:55432/lyftrr`, already seeded.
- **Local Redis is NOT running.** That is useful: it is the fail-soft path, and it must be exercised.
- **Every new AI setting must be declared on the pydantic `Settings` class** in `apps/AI/app/config.py`.
  `Settings` uses `extra="ignore"`, so an undeclared env key is silently ignored and the feature runs on
  its default. This has bitten three times.
- **Do not tune a threshold to make a test pass.** If a measured result contradicts the spec, report it.

---

## File Structure

| File | Responsibility | Task |
|---|---|---|
| `apps/AI/app/services/grounding_cache.py` | *create* — request memo + Redis cache for role grounding | 1, 2 |
| `apps/AI/app/services/trajectory_reflexion.py` | route `_gather_target_role_grounding` through the cache | 1, 2 |
| `apps/AI/app/config.py` | `grounding_cache_enabled`, `grounding_cache_ttl_seconds`, `role_resolution_adjudicate_*` | 2, 4, 5 |
| `CLAUDE.md` | document the `lyftrr:ground:*` prefix under the Redis hard rule | 3 |
| `apps/AI/app/services/taxonomy/role_resolution.py` | *pure* escalation gate — build the shortlist, decide if it is a near-tie | 4 |
| `apps/AI/app/services/taxonomy/role_adjudicator.py` | *create* — prompt, schema, validation, cache, async entry point | 5, 6, 7 |
| `infra/sql/020_role_resolution_adjudication.sql` | *create* — adjudication verdict cache | 6 |
| `apps/AI/docker-entrypoint.sh` | add `020_...sql` to the hardcoded list | 6 |
| `apps/AI/app/services/bff_trajectory_catalog.py` | await the adjudicated resolver on the trajectory path | 7 |

---

## PHASE A — Grounding de-duplication

Ships on its own. Nothing in Phase A adds an LLM call; it only removes search calls.

### Task 1: Collapse the duplicate grounding call inside one request

**Why:** `aspiration_realism_llm._grounding_for` calls
`trajectory_reflexion._gather_target_role_grounding` directly — same function, same 2–4 queries, same
canonical title — and reflexion calls it again itself. `search/factory.py`'s `lru_cache` caches the
*provider object*, not results, so on any request where both run the identical searches are issued
**twice**. Measured: 113 Exa searches across 18 runs; S6, the *easiest* scenario, used 43 of them.

A request-scoped memo fixes this with no infrastructure and no staleness risk, and — unlike the Redis
layer in Task 2 — it still works when Redis is down, which is exactly when you least want to double your
search volume.

**Files:**
- Create: `apps/AI/app/services/grounding_cache.py`
- Modify: `apps/AI/app/services/trajectory_reflexion.py` (`_gather_target_role_grounding`)
- Test: `apps/AI/tests/test_grounding_cache.py` *(create)*

**Interfaces:**
- Produces: `async def cached_role_grounding(canonical_title, industry, *, fetch) -> str`, keyed on
  `(canonical_title.casefold().strip(), industry.casefold().strip())`.
- `fetch` is the existing search body, called **at most once** per key per request.

- [ ] **Step 1: Write the failing test**

`apps/AI/tests/test_grounding_cache.py`:

```python
"""Realism and reflexion must not each pay for the same searches."""

import pytest


@pytest.mark.asyncio
async def test_the_same_role_is_searched_once_per_request() -> None:
    from app.services.grounding_cache import cached_role_grounding, new_request_scope

    calls = []

    async def fetch() -> str:
        calls.append(1)
        return "SNIPPETS"

    with new_request_scope():
        a = await cached_role_grounding("Engineering Manager", "Technology", fetch=fetch)
        b = await cached_role_grounding("Engineering Manager", "Technology", fetch=fetch)

    assert a == b == "SNIPPETS"
    assert len(calls) == 1, "the second caller must not re-issue the searches"


@pytest.mark.asyncio
async def test_a_different_role_is_a_different_key() -> None:
    from app.services.grounding_cache import cached_role_grounding, new_request_scope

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
    """Grounding is web content; it must not live forever in process memory."""
    from app.services.grounding_cache import cached_role_grounding, new_request_scope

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
async def test_an_empty_result_is_not_cached() -> None:
    """A failed search returns ''. Caching that would pin the failure for the
    whole request; a later caller must be allowed to try again."""
    from app.services.grounding_cache import cached_role_grounding, new_request_scope

    calls = []

    async def fetch() -> str:
        calls.append(1)
        return "" if len(calls) == 1 else "RECOVERED"

    with new_request_scope():
        first = await cached_role_grounding("X", "", fetch=fetch)
        second = await cached_role_grounding("X", "", fetch=fetch)

    assert first == ""
    assert second == "RECOVERED"
```

- [ ] **Step 2: Run to verify it fails** (module does not exist yet)

- [ ] **Step 3: Implement `grounding_cache.py`**

Use a `contextvars.ContextVar` holding an `Optional[dict]`. `new_request_scope()` is a context manager
that sets a fresh dict and resets the token on exit. When no scope is active, `cached_role_grounding`
must call `fetch` directly — never raise, and never cache into a global.

Concurrency: two coroutines in the same request may ask for the same key at once. Store an
`asyncio.Future`/`Task` per key rather than the string, so the second awaits the first instead of
starting a second fetch.

- [ ] **Step 4: Route `_gather_target_role_grounding` through it**

Wrap its existing body as the `fetch` callable. Its signature and return contract are unchanged, so
`_grounding_for` needs no edit.

- [ ] **Step 5: Open the scope for the request**

Wrap the body of `generate_paths_payload_for_profile` (or the nearest single entry point covering both
realism and reflexion) in `new_request_scope()`.

- [ ] **Step 6: Run the new tests, then the full suite**

Full suite must stay at the recorded baseline.

- [ ] **Step 7: Measure it live and report the number**

Run one live scenario where realism *and* reflexion both fire (`Junior Software Engineer → Chief
Technology Officer, 2 years`) with real providers, counting Exa searches before and after. **Report the
two counts.** The expected shape is roughly halved on that request; if it is not, say so rather than
adjusting the test.

- [ ] **Step 8: Commit** — `perf(trajectory): search a role's grounding once per request`

---

### Task 2: Redis layer for grounding that recurs across requests

**Why:** Task 1 removes the duplicate *within* a request. The same canonical titles recur *across*
Risers, and `lyftrr-ai` / `lyftrr-ai-celery` are separate services on independently-scaled Cloud Run
instances, so an in-process cache would miss most of the time and go cold on every revision.

Redis rather than a table — deliberately the opposite of `aspiration_realism_verdict` (018). A verdict is
a judgement about a stable shape and must never flip on refresh, so it has no expiry. Grounding snippets
are web content and an *input* to a decision; they go stale, so the TTL is the point.

**Files:**
- Modify: `apps/AI/app/services/grounding_cache.py`
- Modify: `apps/AI/app/config.py`
- Test: `apps/AI/tests/test_grounding_cache.py`

**Interfaces:**
- Key: `lyftrr:ground:v1:{sha256(canonical_title|industry)[:16]}`
- Settings: `grounding_cache_enabled: bool = True`, `grounding_cache_ttl_seconds: int = 604800` (7 days).

- [ ] **Step 1: Write the failing tests**

Cover, with a fake client: a hit returns without calling `fetch`; a miss calls `fetch` and writes with
the TTL; **a Redis error on read still returns a correct result via `fetch`**; a Redis error on write is
swallowed; `grounding_cache_enabled=False` bypasses Redis entirely but leaves Task 1's memo working.

The fail-soft tests are the important ones — `app/derivation/cache.py` already sets this contract
(`derivation.cache.write_failed`, logged and continued), and it was observed against a dead Redis during
the scenario runs.

- [ ] **Step 2: Run to verify they fail**

- [ ] **Step 3: Implement**

Follow `app/derivation/cache.py` for the async client, the `lyftrr:<area>:` prefix convention and the
fail-soft contract. Order: memo → Redis → `fetch`. Never cache `""`. Emit `emit_json` events for
hit/miss/write_failed.

- [ ] **Step 4: Verify fail-soft against the real (absent) local Redis**

Local Redis is not running. Run a live scenario and confirm it completes with correct output and a
logged failure rather than an exception.

- [ ] **Step 5: Full suite, then commit** — `perf(trajectory): cache role grounding in redis with a ttl`

---

### Task 3: Document the new Redis prefix

**Why:** `CLAUDE.md`'s hard rule 8 enumerates every cache prefix (`lyftrr:deriv:*`, `lyftrr:actions:*`,
`lyftrr:bars:*`, `lyftrr:ragjob:*`) precisely so nobody full-flushes and so each has a documented
"safe to delete?" answer. A new prefix that is not listed there is a prefix someone will guess about at
2am.

**Files:** Modify `CLAUDE.md` (hard rule 8).

- [ ] **Step 1:** Add `lyftrr:ground:*` with its answer: **safe to delete** — pure web content with a
      TTL; losing it costs one round of Exa calls and nothing else.
- [ ] **Step 2: Commit** — `docs: document the lyftrr:ground:* cache prefix`

> **Phase A ends here and is independently shippable.** Stop and report the measured before/after search
> counts from Task 1 Step 7 and Task 2 before starting Phase B.

---

## PHASE B — Role-resolution adjudication

### Task 4: The escalation gate (pure, synchronous, no LLM)

**Why:** The adjudicator must be reached only on a genuine near-tie. On the measured sample that is 2 of
10 titles — a confident resolution must stay free. Building the gate first, with no LLM attached, means
the "when do we escalate" decision is testable in isolation and provably inert on unambiguous titles.

**Files:**
- Modify: `apps/AI/app/services/taxonomy/role_resolution.py`
- Modify: `apps/AI/app/config.py`
- Test: `apps/AI/tests/test_role_resolution.py`

**Interfaces:**
- Produces: `AdjudicationRequest | None` — `None` means "deterministic answer stands, do not call".
- Carries: raw title, profile skills + proficiency, YoE, function/industry, and 2–5 candidates
  (`level_id`, canonical title, track, seniority rank, core expectations, raw score).
- Settings: `role_resolution_adjudicate_enabled: bool = True`,
  `role_resolution_adjudicate_margin: float = 5.0`, `role_resolution_adjudicate_max_candidates: int = 5`.

Escalate when **any** holds: top-2 raw-score margin < margin; winning tier is `fuzzy_alias` at medium
confidence; top candidates span more than one track.

- [ ] **Step 1: Write the failing tests**

Use the measured cases as fixtures — they are real, not invented:

```python
def test_a_confident_resolution_does_not_escalate() -> None:
    """Product Manager wins by 66 points. Escalating it would be pure cost."""

def test_a_near_tie_inside_one_track_escalates() -> None:
    """Group Product Manager: director over pm by 1.76, vp_product 3.00 behind."""

def test_the_shortlist_is_bounded_and_ordered_best_first() -> None:

def test_an_unresolved_title_does_not_escalate() -> None:
    """Nothing to adjudicate between. Generation handles unresolved."""
```

- [ ] **Step 2–4:** Verify failing, implement, verify passing.

- [ ] **Step 5: Prove inertness on the frozen cases**

Run `tests/test_role_synthesis_isolation.py` — all **128** frozen cases must be unchanged. This is the
acceptance criterion that matters most: the resolver feeds identity, readiness, movement classification
and filtering, so a change here must be provably inert on titles that were never ambiguous.

- [ ] **Step 6:** Report **how many of the 128 frozen cases would escalate**. If it is more than a
      handful, the margin is too wide — say so with the number rather than adjusting it silently.

- [ ] **Step 7: Commit** — `feat(taxonomy): detect ambiguous role resolutions`

---

### Task 5: The adjudicator — prompt, strict schema, shortlist-bounded validation

**Files:**
- Create: `apps/AI/app/services/taxonomy/role_adjudicator.py`
- Test: `apps/AI/tests/test_role_adjudicator.py` *(create)*

**Interfaces:**
```json
{ "level_id": "product_management.pm" | null, "confidence": "low|medium|high", "reason": "<=200 chars" }
```

- [ ] **Step 1: Write the failing tests**

Must cover: a `level_id` **not on the shortlist is rejected** (A6) and never stored; `null` is a valid
answer returning the leg to unresolved; a malformed response after retries raises
`SchemaReflectionExhausted` for the caller to floor; `reason` is truncated, never load-bearing.

- [ ] **Step 2–4:** Verify failing, implement via `complete_with_schema_reflection`, verify passing.

The prompt states the candidates are the **only** permissible answers, gives each candidate's
distinguishing facts (track, seniority rank, core expectations) and asks which best matches the person's
actual work. It must not be told which one the deterministic tiers preferred — that would just launder
the existing guess.

- [ ] **Step 5: Commit** — `feat(taxonomy): llm adjudicator over a resolution shortlist`

---

### Task 6: Verdict cache (migration 020)

**Files:**
- Create: `infra/sql/020_role_resolution_adjudication.sql`
- Modify: `apps/AI/docker-entrypoint.sh` — **same commit**
- Modify: `apps/AI/app/services/taxonomy/role_adjudicator.py`
- Test: `apps/AI/tests/test_role_adjudicator.py`

Key: `(normalized_title, shortlist_fingerprint, prompt_version)`. The shortlist is part of the key
because the same title against a different candidate set is a different question. Mirror
`aspiration_realism_verdict` (018): natural readable key, `model` and `raw_response` columns.

- [ ] **Step 1:** Write failing cache round-trip tests, including "cache unavailable → still answers".
- [ ] **Step 2–3:** Implement; apply locally against `infra-postgres-1` and confirm idempotency over
      three consecutive runs.
- [ ] **Step 4:** Confirm `020` is in the entrypoint list.
- [ ] **Step 5: Commit** — `feat(taxonomy): cache adjudication verdicts by shape`

---

### Task 7: Wire it in, with the deterministic pick as the floor

**Files:**
- Modify: `apps/AI/app/services/taxonomy/role_adjudicator.py`
- Modify: `apps/AI/app/services/bff_trajectory_catalog.py`
- Test: `apps/AI/tests/test_role_adjudicator.py`

`resolve_profile_roles` stays **synchronous, pure and offline** — its docstring says so and much depends
on it. Add an async layer that calls it first and escalates only when Task 4's gate fires. This mirrors
the realism work (`a8149d0..c28acaa`) for the same reasons: making the resolver async would push `await`
into every caller and test for a path skipped in the common case, and would bury the deterministic floor
inside a coroutine where it cannot be exercised without an event loop.

- [ ] **Step 1:** Failing tests — LLM error / timeout / schema exhaustion / no provider each return
      **today's deterministic pick**, never unresolved-by-failure.
- [ ] **Step 2–3:** Implement, verify.
- [ ] **Step 4:** Full suite at baseline; confirm the frontend/backend/libs file count is still **0**.
- [ ] **Step 5: Commit** — `feat(taxonomy): adjudicate ambiguous resolutions on the trajectory path`

---

### Task 8: Live acceptance

Real providers, seeded harness. No mocks.

- [ ] **A1** `Group Product Manager` is adjudicated; the chosen level is defensible against the three candidates
- [ ] **A2** `Product Manager` (66-point margin) makes **no** LLM call
- [ ] **A3** A management title with its alias removed does not land in the IC track
- [ ] **A4** Repeating a scenario is a cache hit — 0 chat calls
- [ ] **A5** With the LLM forced to fail, the deterministic pick still resolves
- [ ] **A6** A `level_id` outside the shortlist is rejected, not stored
- [ ] **A7** All 128 frozen cases unchanged for every non-escalating title
- [ ] **A8** Suite at its pre-existing failures
- [ ] **Regression guards:** S3 stays `50% EM [BEST] / 31% CTO`; marketing harness stays
      `77.5 / 46.9 / 43.8`. Both asks are unambiguous, so adjudication must not touch them — if these
      move, the gate is firing where it should not.
- [ ] **Report** total chat/embedding/search counts for the acceptance run against the 55/19/113 baseline
      from the scenario report, so the net effect on provider volume is measured rather than asserted.

- [ ] **Commit** — `docs(taxonomy): adjudication live acceptance results`

---

## Deploy notes

Migrations **016, 017, 018, 019** and now **020** must run via `lyftrr-ai-migrate` before the AI service
is deployed. `role_resolution_adjudicate_enabled` and `grounding_cache_enabled` default to `True` in
code; if either should ship dark, set it explicitly on **both** `lyftrr-ai` and `lyftrr-ai-celery` —
setting one and forgetting the other has silently broken the AI path before.
