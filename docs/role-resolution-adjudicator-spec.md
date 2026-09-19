# Role resolution — LLM adjudication of close calls

**Status:** Spec
**Date:** 2026-09-19
**Branch:** `ai-hotfix`
**Related:** [Realism as an LLM decision](./realism-llm-decision-spec.md), [Matching design](./trajectory-matching-design.md)

---

## 1. Problem

Role resolution decides which taxonomy level a free-text title maps to. Everything downstream depends
on it: the identity leg of the match score, the readiness leg, movement classification, and which
catalog rows survive filtering. A wrong level is not a wrong number in one place — it is a wrong
premise for the whole page.

Resolution runs deterministic tiers in order: exact alias, normalized alias, fuzzy track match, skills
ranking, unresolved. `role_resolution.py` is **synchronous, pure and offline** by design, and its
module docstring says so.

Two failures survive that design, and they are different from each other.

### 1.1 Near-ties are decided by a hair, with nothing to arbitrate

Measured live against the seeded taxonomy:

```
Group Product Manager  ->  product_management.director      confidence: medium
        36.333  product_management.director
        34.571  product_management.pm             <- 1.76 points behind
        33.333  product_management.vp_product     <- 3.00 points behind
```

Three plausible levels inside three points. One is chosen; nothing adjudicates, and the Riser is given
a Director's expectations because of a 1.76-point gap. `Engineering Program Manager` has the same shape
at 3.57 points.

The existing margin constants (`_FUZZY_TRACK_MARGIN_DEFAULT = 5.0`, `_CROSS_TRACK_MARGIN_DEFAULT = 10.0`)
refuse an exact tie and fall through to the next tier, but a 6-point margin wins silently and a
1.76-point margin inside one track is never tested at all.

### 1.2 The skills tier points the wrong way for management titles

```
Engineering Manager  ->  engineering_management.em    (resolved by the ALIAS)
        60.143  product_ic_eng.sde_4     <- what the skills tier actually preferred
        50.444  product_ic_eng.sde_3
```

`Head of Engineering` behaves the same way. Management expectations overlap heavily with senior IC
ones, so the skills signal prefers an IC level for a management title. The alias rescues both cases
here — which means the defect is invisible **exactly until a management title has no alias**, and then
the skills tier answers confidently in the wrong track.

This is not fixed by the discrimination guard in `83ad1d7`. That guard removes *no-evidence* answers
(a Registered Nurse scoring on `_yoe_bonus` alone). These two cases have real evidence; it is
ambiguous or misleading, which is a different problem and needs a different instrument.

### 1.3 What this is NOT

Not the unresolved case. When nothing resolves, generation already handles it and a synthesized level
is not needed for the trajectory to be produced. `role_synthesis` exists for minting levels, is gated
by `role_synthesis_enabled` (**default `False`, absent from `.env`, so off everywhere**), and is
reachable only from `/internal/taxonomy/resolve-profile-roles`, which the Node backend calls — not
from the trajectory path. Turning it on is a separate decision with its own blast radius, and this
spec neither needs nor assumes it.

---

## 2. Design

**The deterministic tiers decide. The LLM is called only when they are genuinely undecided.**

### 2.1 Adjudicate a shortlist, never generate

The model receives the candidates the deterministic tiers produced and picks one, or declines. It may
not name a level that is not on the list, and it may not invent a title. This keeps the decision inside
the taxonomy and makes the output trivially validatable.

| Input | Source |
|---|---|
| the raw title as typed | profile |
| profile skills, with proficiency where assessed | profile |
| years of experience | profile |
| declared function / industry | profile |
| 2–5 candidate levels: `level_id`, canonical title, track, seniority rank, core expectations, score | the deterministic ranking |

Output:

```json
{ "level_id": "product_management.pm" | null, "confidence": "low|medium|high", "reason": "<= 200 chars" }
```

`null` means "none of these fits" and is a legitimate answer — it returns the leg to unresolved, which
the pipeline already handles. Validation rejects any `level_id` not on the shortlist.

### 2.2 Escalate only on a genuine near-tie

The gate, evaluated after the deterministic tiers produce a ranking:

- top-2 raw-score margin < `role_resolution_adjudicate_margin` (proposed default **5.0**), **or**
- the winning tier is `fuzzy_alias` at medium confidence, **or**
- the top candidates span more than one track

If none holds, the deterministic answer stands and **no call is made**. On the measured sample that is
8 of 10 titles. A confident resolution must stay free.

### 2.3 Cache by shape, as with realism

Key: `(normalized_title, shortlist fingerprint, prompt_version)`.

The shortlist is part of the key because the same title with a different candidate set is a different
question. Job titles repeat heavily across users, so in production the hit rate should approach 1 —
this is one call per novel ambiguous shape globally, not per request. `aspiration_realism_verdict`
(018) is the pattern; a new table mirrors it.

### 2.4 Async layer over the sync resolver

`resolve_profile_roles` stays synchronous, pure and offline. A new async function calls it first and
escalates only when §2.2 fires. This is the shape used for realism in `a8149d0..c28acaa` and it is
deliberate: making the resolver itself async would push `await` into every caller and every test for a
path that is skipped in the common case, and would bury the deterministic floor inside a coroutine
where it can no longer be exercised without an event loop.

### 2.5 Failure handling

LLM error, timeout, schema exhaustion, or no provider → **today's deterministic pick**. Never
unresolved-by-failure: a degraded answer is the existing answer, not a worse one.

---

## 3. Consolidation assessment

Requested explicitly: the resolved path is accumulating provider calls, and Gemini 429s are a real
operational concern. Measured over the 18-run scenario exercise
(`trajectory-matching-scenario-report.md`): **55 chat, 19 embedding, 113 Exa** — roughly 3 chat and 6
searches per run. Retry/backoff already exists (`llm_retry_max_attempts` and friends), so a 429
degrades to latency rather than an error, but the volume is real.

### 3.1 One duplication is real and worth fixing

`aspiration_realism_llm._grounding_for` **calls reflexion's `_gather_target_role_grounding` directly** —
the same function, the same 2–4 queries, on the same canonical title. `search/factory.py`'s `lru_cache`
caches the *provider object*, not results, so on a request where both realism and reflexion run, the
identical searches are issued **twice**.

A grounding cache keyed on `(canonical_title, industry)` removes that duplication for both callers.
This is the single clearest win, and it is where the 429 exposure actually lives: S6 — the *easiest*
scenario, both legs resolved, no reality check — burned **43 of the 113 searches**.

**Where it caches — two layers, because there are two duplications.**

| | Duplication | Mechanism |
|---|---|---|
| Within one request | realism and reflexion call the same function in one call stack | request-scoped memo on the call path — no infrastructure, no staleness, no failure mode |
| Across requests | the same canonical title recurs across Risers | **Redis**, prefix `lyftrr:ground:*`, TTL in days |

Redis rather than a table, which is the **opposite** of the choice made for the realism verdict, and
for a reason. A verdict is a judgement about a stable shape: it must be durable and must never flip on
refresh, so `aspiration_realism_verdict` (018) has no expiry. Grounding snippets are web content — an
*input* to a decision rather than the decision — and they go stale. A durable table would serve today's
snippets indefinitely. The TTL is the point.

Redis rather than an in-process LRU because `lyftrr-ai` and `lyftrr-ai-celery` are separate services
and Cloud Run scales instances independently; a per-process cache would miss most of the time and go
cold on every revision. `app/derivation/cache.py` already establishes the async client, the
`lyftrr:<area>:` prefix convention (so it is deletable by `SCAN` + pattern, never a full flush) and the
fail-soft contract — it logs `write_failed` and continues, which was observable against a dead Redis
during the scenario runs. Grounding must behave the same: Redis down costs latency, never correctness.

Key on `(canonical_title, industry)` rather than a hash of the generated query list — that is the
semantic unit, and it survives any later tuning of the query phrasing.

**One honest downside.** Once shared, a poor snippet set feeds *both* realism and the judge, where
today each draws independently. The queries are identical, so in practice the results already would be
near-identical — but a single bad grounding result now influences two decisions instead of one.

### 3.2 Merging prompts is mostly a false economy

- **Adjudication into another call.** Adjudication is cheap, narrow and highly cacheable; job titles
  repeat, so its steady-state cost tends to zero. Folding it into an uncacheable call converts a
  near-free decision into a per-request one. Strictly worse.
- **Realism into the reflexion judge.** Superficially similar — both ask "is this sensible", both
  grounded. But realism decides *before* generation what the target should even be, and the judge
  evaluates *after* generation whether a produced card is valid. Merging them forces one stage to wait
  for the other's inputs, and couples a cached decision to an uncached loop.
- **Milestones/activities.** Runs post-selection, for the chosen path only. Different stage, different
  inputs.

### 3.3 The lever is fewer calls, not fewer prompts

The realism cache already demonstrated this: repeat scenarios ran **0 chat, 0 search**. The same
mechanism applied to adjudication (§2.3) and to grounding (§3.1) reduces steady-state volume far more
than any prompt merge would.

**Net effect of this spec:** adds at most one chat call, only on a cache-miss ambiguous title (2 of 10
measured), and §3.1 removes 2–4 Exa calls on every request where realism and reflexion both run.
Expected net change in provider calls is **negative**.

§3.1 is separable and lands first if you want the rate-limit relief without the new capability.

---

## 4. Acceptance

Measured live on the seeded harness with real providers.

| # | Criterion |
|---|---|
| A1 | `Group Product Manager` is adjudicated, and the chosen level is defensible against the three candidates |
| A2 | A title the deterministic tiers resolve confidently (`Product Manager`, 66-point margin) makes **no** LLM call |
| A3 | A management title with its alias removed does not land in the IC track (§1.2) |
| A4 | Repeating a scenario is a cache hit — 0 chat calls |
| A5 | With the LLM forced to fail, the deterministic pick still resolves |
| A6 | A model answer naming a `level_id` outside the shortlist is rejected, not stored |
| A7 | `test_role_synthesis_isolation`'s 128 frozen cases are unchanged for every title that does not escalate |
| A8 | Suite stays at its pre-existing failures |

A7 is the one that matters most: the resolver feeds everything, and a change here must be provably
inert on titles that were never ambiguous.

---

## 5. Out of scope

- `role_synthesis_enabled` and whether the trajectory path should reach synthesis (§1.3). Separate
  decision, separate blast radius.
- Re-tuning `_CROSS_TRACK_MARGIN`, `_FUZZY_TRACK_MARGIN`, `role_resolution_skill_min_score`. The
  escalation gate makes near-ties visible; tuning them is a different exercise.
- Fixing §1.2's underlying cause — that management and senior-IC expectations overlap in
  `role_level_skills`. Adjudication contains the symptom; better expectation data is the cure and is a
  taxonomy-content task.
