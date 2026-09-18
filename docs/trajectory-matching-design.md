# Trajectory matching — design

**Status:** Design complete — live-test access unresolved (§7.4)
**Date:** 2026-09-19
**Branch:** `ai-hotfix`
**Supersedes:** `docs/trajectory-matching-remediation-spec.md` (earlier, narrower spec — S1–S5 there are folded in below)
**Prior work:** commit `e6d789e` — overshoot ceiling, movement-filter empty-return, retrieval-rank placeholder

---

## 1. Problem

A Riser asking **"Marketing Analyst → Marketing Manager in 2 years"** received three cards:

| | Card | Timeline | Fit |
|---|---|---|---|
| A | Marketing Analyst to Head of Marketing | 3–4 years | 67% |
| B | Marketing Analyst to Chief Marketing Officer | 4–7 years | 67% |
| C | Marketing Analyst to Chief Marketing Officer | 8–12 years | 67% |

None answered the question. Two were duplicates. Card A's reason read *"Transition from a
finance team leadership role…"*. All three scored identically.

### Intended flow (product owner)

1. Resolve current role from skills + proficiency (with fuzzy / description support)
2. Resolve target role
3. Resolve levels, proficiency-aware
4. Match trajectories **role → role + level**, with a seniority buffer
5. No match → LLM-generate → persist

### What actually happens

Step 4 is *text-retrieve-then-filter*. Both ends are resolved to `level_id`, that result is
reduced to a veto plus a +5 boost, and ranking is `rapidfuzz.WRatio` on title strings.
Identity is resolved, discarded, then re-derived from text.

---

## 2. Root causes

Ten distinct defects were identified. Three are fixed; the rest are the subject of this design.

| # | Defect | Status |
|---|--------|--------|
| RC1 | `filter_vertical` had a seniority floor but **no ceiling** — every level above the ask qualified | fixed `e6d789e` |
| RC2 | All three movement filters ended `return out or candidates` — returned the **unfiltered pool** when nothing matched | fixed `e6d789e` |
| RC3 | RRF-injected rows loaded with nominal `rank=40.0`, exactly equal to `trajectory_bff_min_rank=40.0`, so `40.0 < 40.0` is False and they cleared the gate on a constant | fixed `e6d789e` |
| RC4 | For synthetic levels `ordinal` is an **allocation counter, not seniority** (`_allocate_ordinal` docstring says so). Every non-engineering role is affected. **Makes the RC1 fix conditional or wrong.** | open — S1 |
| RC5 | `filter_horizontal` applies **no seniority bound at all**; exact level match and mere track match append identically | open — S3 |
| RC6 | `_DOMAIN_GROUPS` is a hardcoded token list with six entries (fashion, healthcare, finance, software, product, sales). **No marketing.** An empty target-group set is treated as "no restriction", so reflexion Rule 3 **vacuously passes anything** | open — S9 |
| RC7 | Generated-row reuse fingerprint includes `skill_keys`, which are near-unique per user → cache never hits across users → **every user mints a new catalog row** | open — S5 |
| RC8 | `score_trajectory_dual_fit` returns `min(role_fit, skill_fit)`; the skill leg is `\|P∩C\|/\|P\|` over a flat bag of all document skills, so longer trajectories score higher and the role signal (incl. the +5 exact-level boost) is discarded | open — separate spec |
| RC9 | `_path_card_title` rewrites titles as `{profile.current_role} to {item.target_title}`, hiding the row's real start role | open — S7 |
| RC10 | Reflexion's judge receives the **card's** `pathName` / `whyThisPath`, never the catalog row, and **never `current_role`** — structurally blind to a wrong start | open — S9 |

### Workstream ids

Referenced throughout. Defined here once so the root-cause table, components and sequencing
cannot drift apart.

| ID | Workstream |
|----|------------|
| S1 | `seniority_rank` — make ordinal mean seniority |
| S2a | Backfill `start_level_id` / `target_level_id`; read the columns in retrieval |
| S2b | Thread `skill_proficiency` into role resolution |
| S3 | Role identity in the movement filters — horizontal bound + match tiers |
| S4 | `ladder_kind` replaces `is_management_track` |
| S5 | Identity join + generation hygiene (pair-level fingerprint, advisory lock) |
| S6 | Fit rerank (vector within the identity-matched set) |
| S7 | Card composition — no title rewrite, discriminators, dedupe |
| S8 | Resolution: vector recall + LLM decide-or-propose, `MatchContext` |
| S9 | Reflexion rewire — row-not-card inputs, taxonomy domain check |
| S10 | Reality Check nearer goal (D18) |

### Supporting findings

- **No vector or semantic signal exists in role resolution.** Tiers are: exact alias → normalized alias → fuzzy track (rapidfuzz) → skills → unresolved. Embeddings exist only in *trajectory* retrieval; SPLADE is off by default.
- **Proficiency is parsed and discarded.** `ProfileFields.skill_proficiency` (BARS 0–3) is never passed to `resolve_profile_roles`, so `_score_level_skills` assumes `2` for every skill.
- **`career_trajectories.start_level_id` / `target_level_id` columns exist** (created by `006_role_taxonomy.sql`, which is applied) but `trajectory_retrieval.py` **never selects or filters on them**. Level ids are read only from `document` JSONB.
- **The composite `(start_level_id, target_level_id)` index does NOT exist in any deployed environment.** An earlier revision of this document claimed it did — that was wrong. `idx_career_trajectories_level_pair` is defined only in `infra/sql/008_taxonomy_and_trajectory_skill_links.sql`, which **is never applied**: `apps/AI/docker-entrypoint.sh` applies `infra/sql` from a hardcoded list, and that list names the colliding `008_role_level_skills.sql` instead. **S5 must create the index, not assume it.** Three other objects are lost the same way — `career_trajectory_skills` (queried by `apps/AI/scripts/backfill_trajectory_skill_links.py`), `skill_label_unmapped`, and the `normalize_role_alias()` function.
- **Curated seed rows carry no level ids at all** (0 of 5 in `sample_trajectories.json`), so their level is recovered by fuzzy title lookup — which returns `None` outside the taxonomy, silently disabling all level logic for that row.
- **The shipped taxonomy has 6 tracks / 11 levels**, all engineering/product/analytics. No marketing.
- **Reflexion is disabled by default** (`trajectory_reflexion_enabled=False`); only the mechanical halves of Rules 2 and 3 run in production.
- **`is_management_track` is hardcoded** to `track_id == "engineering_management"` and its branch in `classify_movement` is dead code (both branches return `HORIZONTAL`).

---

## 3. Decisions

Each decision below was explicitly confirmed by the product owner.

| # | Decision | Rationale |
|---|----------|-----------|
| D1 | **Identity-first.** Rows whose `target_level_id` is the resolved target are the answer. Adjacent rows are a labelled fallback, never peers | The screenshot's failure was three cards presented as equals when one question was asked |
| D2 | No exact row → **generate, but only when target confidence is `high`**. Fuzzy/unresolved target → show adjacent, do not generate | Generating against a guessed destination persists an invented role that is then retrieved for other users |
| D3 | Start leg: **same ladder/track, at-or-below** the user's seniority | A path starting below you is walkable; one starting above you or in another function is not |
| D4 | Unresolved start → **synthesize the level inline**, then match | Compounding coverage: the next user with that title resolves exactly. Accepted despite blocking-path cost |
| D5 | **Movement-dependent join key** (see §4) | Exact `(start,target)` pair join is vertical-shaped; horizontal pair space is ~N² and can never be covered |
| D6 | **Taxonomy = identity, vector = fit-within-identity, LLM = synthesis + generation only** | Each layer answers the question it is good at |
| D7 | Fit-rerank query **excludes role titles** | Titles are consumed upstream; including them flattens similarity across candidates that share a pair |
| D8 | Role resolution gains **vector recall + LLM decide-or-propose**, `confidence=medium`, editorial gate, alias write-back with provenance | Target leg has only alias+fuzzy (skills are deliberately gated there). Vector alone is seniority-blind; LLM alone is slow. Reverses an earlier decision to defer |
| D9 | **Model B** — multiple rows per `(start,target)` pair, discriminated by `function_specialization` / `industry_sub_sector` / `matching_profile`; `branching` links alternatives | What the schema already expresses; stages and the per-user copy are linear per row |
| D10 | **Catalog identity key excludes skills**; personalisation lives in the per-user overlay | Skills in the key made the cache per-user, minting a row per request |
| D11 | `seniority_rank` separate from `ordinal`. NULL → skip the buffer, exact matches only. **Never fall back to `ordinal`** | Falling back reinstates RC4 |
| D12 | Buffer stays **1**, now measured on `seniority_rank` and applied to horizontal as well | Already shipped as `trajectory_max_target_overshoot_levels` |
| D13 | `ladder_kind` (open vocabulary) on the track replaces `is_management_track` | "Management vs IC" is a ladder property; "principal/staff/senior" is seniority — the boolean conflated them |
| D14 | **`MatchContext`** built once at resolution and threaded through matching, generation, reflexion and composition. Evaluators read the **catalog row, never the card** | Re-deriving identity from raw strings downstream is the root pattern behind most defects here |
| D15 | `_DOMAIN_GROUPS` replaced by taxonomy `function` / `track_id` comparison | A hand-maintained token list needs an entry per function forever; each gap is found via a production incident |
| D16 | **Advisory lock on the generation identity key** | Pair-level fingerprint removes sequential duplicates, not concurrent ones |
| D17 | One **~8 s wall-clock budget** for resolve → match → generate, checked at stage boundaries | `role_synthesis_timeout_seconds=12.0` alone can consume the whole request |

| D18 | **Reality Check's nearer goal is in scope** — the three red `aspiration_realism` tests going green is part of done | EC3/EC4 depend on it; it is currently broken, not merely untested |
| D19 | Live runs execute with **reflexion enabled** | `fill_nearer_goal_via_web_search_if_missing` only runs when enabled, and it is a nearer-goal code path |

### Deferred

- Semantic role resolution beyond D8's vector+LLM tier (e.g. resolving from free-text descriptions).
- RC8 — the `min(role_fit, skill_fit)` rework and two-legged skill match against `role_level_skills`. Depends on S1 and S3 for a trustworthy role leg.

---

## 4. Architecture

```
1  RESOLVE START          alias → normalized alias → vector recall → LLM decide-or-propose
                          → fuzzy track → skills(+proficiency)
   └─ unresolved?         → synthesize level inline (budgeted) → retry
                          → still unresolved: start leg unconstrained, flag on request

2  RESOLVE TARGET         same tiers; carries confidence (high / medium / low)
                          skills tier stays gated on this leg (an aspirational target must
                          not be scored against the user's current skills)

3  BUILD MatchContext     both legs' level_id, canonical_title, aliases, track, ladder_kind,
                          seniority_rank, confidence, method + movement, transition_type,
                          skills, proficiency, years, industry, function

4  CLASSIFY MOVEMENT      vertical | horizontal | lateral, on seniority_rank (never ordinal)

5  IDENTITY JOIN          movement-dependent, SQL on (start_level_id, target_level_id)
      vertical    target == resolved target (+buffer);  start same track, at-or-below
      horizontal  target == resolved target (+buffer);  start same track/function
      lateral     target == resolved target;            start same track
   └─ rows may share a pair — expected under D9

6  FIT RERANK             vector similarity over embedding_text, within the joined set.
                          Query = ambition + preferences + industry + skill character.
                          NO role titles.

7  EMPTY JOIN?            target confidence high → generate → persist → card 1
                          else                  → adjacent rows, labelled; no generation

8  COMPOSE                card 1 = best identity match (or generated)
                          cards 2..n = other rows sharing the identity, distinguished on the
                          card by function_specialization / industry_sub_sector
                          adjacent rows only as labelled fallback, never as peers

9  EVALUATE (reflexion)   reads MatchContext + the catalog ROW (never the card)
```

**What changes character:** retrieval stops being "text search, then veto." Step 5 decides
*whether a row answers the question*; step 6 decides *which answer suits this person*.
Lexical/FTS retrieval drops to a fallback leg for rows without level ids, shrinking as the
backfill lands.

### Why the join key is movement-dependent

For **vertical**, transitions are dense and predictable — a 5-rung track has ~4 meaningful
adjacent pairs, so exact pair coverage is achievable.

For **horizontal**, the pair space is ~N² across functions and ladders. Exact pair join
returns empty almost always, which under D1 would send nearly every career switch to
generation — a bypass, not a filter. It is also wrong on the merits: for a pivot the salient
fact is *what you are leaving and entering* (function, ladder), not which rung you stood on.
"Data Analyst → Marketing Manager" differs from "Marketing Analyst → Marketing Manager" in a
way that matters; "Marketing Analyst" vs "Senior Marketing Analyst" mostly does not.

### What the vector adds, concretely

After the identity join for a horizontal marketing move, every surviving row targets
`marketing_mgmt.manager` from a marketing IC start — say a performance/paid-media route, a
brand route, and a B2B-SaaS demand-gen route. **By taxonomy all are equally correct**; it has
spent all its information.

They differ in what `embedding_text` carries — a real example from the catalog:

> *"Career trajectory for a mid-career Senior Software Engineer with 4-7 years… This is a
> vertical growth IC-track path suitable for backend and full-stack engineers in Bangalore,
> Hyderabad, Pune, or remote roles **who prefer solving deep technical problems over people
> management**…"*

A profile whose ambition reads *"own the numbers and prove ROI, not manage creative"* ranks
demand-gen and performance top, brand last. Today `WRatio` on near-identical titles produces
a flat, arbitrary order — which is the "all 67%" symptom.

This only works under D7: query with the titles and every candidate contains those tokens,
similarity is flat, and the vector contributes nothing.

---

## 5. Components

### Layer 1 — Resolution

| Component | Does | Interface |
|---|---|---|
| `taxonomy/level_embeddings.py` *(new)* | Vector index over role levels (canonical title + aliases + expected skill labels) | `nearest_levels(text, k, track_hint=None) -> [(LevelRecord, score)]` |
| `taxonomy/role_decide_llm.py` *(new)* | Pick from k candidates or propose a new level | `decide_or_propose(title, candidates, ctx) -> Decision` |
| `taxonomy/alias_writer.py` *(extend)* | Persist resolved title as alias | `apply_alias(..., source="llm_resolution")` |
| `MatchContext` *(new)* | Single source of truth for both resolved legs | dataclass, output of resolution |

Vector and LLM tiers fire **only on alias miss**. LLM results are `confidence="medium"`,
`method="llm_resolved"` — never `high` — and enter the editorial queue. Alias write-back must
call `invalidate_taxonomy_cache()`.

### Layer 2 — Seniority and movement

| Component | Change |
|---|---|
| `LevelRecord.seniority_rank` | nullable; seniority, distinct from `ordinal` (allocation counter) |
| `TrackRecord.ladder_kind` | `ic` / `management` / … open vocabulary; replaces `is_management_track` |
| `movement_classify` *(rewrite)* | Classify on `seniority_rank`; bound horizontal; emit match tier |

`Tier` = `exact_level` > `same_track_within_buffer` > `text_only`, and is the **primary** sort
key ahead of any fit score, so identity cannot be outvoted by a fuzzy title.

### Layer 3 — Identity join

`services/trajectory_identity_join.py` *(new)*

```python
async def join_by_identity(conn, ctx: MatchContext, *, buffer) -> list[TrajectorySearchItem]
```

Movement-dependent SQL against `(start_level_id, target_level_id)`. Returns `[]` when nothing
matches — that emptiness is the generation trigger, and is now a fact about the catalog rather
than about string similarity.

### Layer 4 — Fit rerank

`services/fit_rerank.py` *(new)*

```python
def build_fit_query(ctx: MatchContext) -> str   # ambition, preferences, industry, skill character
async def rerank_by_fit(conn, items, fit_query) -> list[tuple[item, float]]
```

`build_fit_query` **must exclude role titles**; that exclusion gets its own test because it
would regress silently.

### Layer 5 — Generation and catalog hygiene

| Component | Change |
|---|---|
| `normalize_profile_fingerprint` | Drop `skill_keys`. Key = `(start_level_id, target_level_id, function_specialization, industry_sub_sector)` |
| generation gate | Fire only when target confidence is `high` (D2) |
| generation concurrency | `pg_advisory_xact_lock` on the identity key; second writer reads the first's row |
| persistence | Stamp level ids on **columns**, not only the document |

### Layer 6 — Composition

Drop the `_path_card_title` start-role rewrite (RC9). Surface
`function_specialization` / `industry_sub_sector` on cards sharing a pair. Dedupe on
`(pair + discriminator)` rather than title similarity. Label adjacent rows as adjacent.

### Layer 7 — Evaluation (reflexion)

- Judge inputs become `MatchContext` + the catalog **row** (`start_title`, `target_title`,
  level ids) — never `pathName` / `whyThisPath`, which are presentation fields and must not be
  load-bearing for correctness.
- Judge prompt gains the **start role**, so the question becomes "is this the transition *this
  person* asked for", not "is this vaguely about the target".
- `_gather_target_role_grounding` searches the resolved **canonical title** (aliases as
  alternates), not the user's raw string.
- `_target_domain_groups` / `_DOMAIN_GROUPS` replaced by taxonomy function/track (D15). This
  also removes `filter_catalog_by_stated_domain`'s token matching, which has the same gap.
- Rule 3 becomes largely redundant — its guarantee is now structural via the identity join.
- Rule 1 becomes *more* valuable as generation frequency rises; revisit the default-off
  decision, likely async or sampled rather than inline.
- **Coupling:** `_retry_generation_with_feedback` calls `retrieve_merged_paths` and
  `compose_requested_and_catalog_cards`, both changing here. Reflexion must move in lockstep or
  the retry path silently diverges from the main path.

### Schema

```
013  role_levels.seniority_rank      + backfill from raw_response->>'ordinal_hint'
014  role_tracks.ladder_kind         + seed engineering_management='management'
015  role_level_embeddings           (level_id, embedding, model, updated_at)
016  backfill career_trajectories.start_level_id / target_level_id
```

`ordinal_hint` is **not** a column — it lives inside `role_level_synthesis.raw_response`
JSONB. It is therefore recoverable for every already-synthesized level with
`(raw_response->>'ordinal_hint')::int`: **no re-synthesis and no LLM spend to backfill.**
Rows predating the field, or from an older `prompt_version`, may lack the key — guard with
`raw_response ? 'ordinal_hint'`, report the fall-through count, and leave those NULL (D11).

### Refactor folded in

`bff_trajectory_catalog.py` is **2291 lines** holding retrieval, scoring, filtering, card
projection, milestone mapping and refinement. Layers 3–4 pull matching out of it; card
projection moves to `bff_path_cards.py`. Not unrelated cleanup — every component above would
otherwise be edited inside that one file.

---

## 6. Error handling and degradation

### Latency budget

One wall-clock budget for resolve → match → generate, checked at stage boundaries rather than
as per-call timeouts that compose into a minute.

| Stage | Budget | On exhaustion |
|---|---|---|
| Resolution (alias / vector) | 300 ms | fall through to fuzzy + skills |
| Resolution LLM | 2.5 s | best vector candidate at `confidence=low` |
| Identity join + fit rerank | 500 ms | lexical fallback leg |
| Generation | remaining, floor 4 s | degraded card set |
| **Total** | **~8 s** | |

`role_synthesis_timeout_seconds=12.0` must come **down** under the shared budget.

### Degradation ladder

Governing rule: **no failure may produce a confident-looking card.** Today every failure path
converges on the same 67%-looking option set, which is why the bug was invisible. Each
degradation is either labelled or empty.

| Failure | Behaviour | User sees |
|---|---|---|
| Vector index unavailable | skip tier; fuzzy + skills as today | normal (tier is additive) |
| Resolution LLM timeout/error | best vector candidate, `confidence=low`. **No alias write-back, no generation** | adjacent rows, labelled |
| Synthesis fails | start leg unconstrained, request flagged | target-matched rows only |
| Identity join empty + low target confidence | no generation (D2) | adjacent rows, labelled |
| Generation timeout/error | no card 1 | adjacent rows, labelled + explicit "no exact path yet" state |
| Join/DB error | lexical leg | degraded, flagged in telemetry |

The **labelled-adjacent state needs real design** — it is the honest version of what the
screenshot did dishonestly, and it becomes a common path rather than an edge case.

### Concurrency

Synthesis is already safe (`pg_advisory_xact_lock` on normalized title + PK on
`role_level_synthesis.normalized_title`). Generation is **not** — see D16.

### NULL seniority — a property worth naming

Because identity is the primary key and seniority only drives the *buffer*, a NULL
`seniority_rank` degrades to **exact-target-level matches only**: strictly narrower, never
wrong, with generation picking up the slack. That is the right failure direction.

### Cache coherence

- Alias write-back must `invalidate_taxonomy_cache()`, else the worker that just resolved a
  title still misses it next request and workers disagree.
- `resolve_roles_with_cache` gains proficiency in its key; hit rate will drop — measure before
  and after rather than assuming it is free.

---

## 7. Testing

### 7.1 Deterministic (CI, no LLM, no DB)

The bulk of correctness. Fast, runs on every commit.

| Area | Key cases |
|---|---|
| Seniority | Synthetic track whose insertion order contradicts seniority resolves correctly; NULL `seniority_rank` → exact-only, never falls back to `ordinal` |
| Movement | vertical/horizontal/lateral on `seniority_rank`; `ladder_kind` drives `ic_to_management` for a non-engineering track |
| Identity join | Movement-dependent keys; buffer applied to horizontal; `[]` returned rather than the unfiltered pool |
| Tiers | `exact_level` sorts above `same_track_within_buffer` regardless of fuzzy title score |
| Fit query | **`build_fit_query` contains no role titles** — its own test; regresses silently otherwise |
| Catalog identity | Fingerprint excludes skills; two profiles differing only in skills produce one row |
| Composition | No start-role rewrite; discriminator shown on cards sharing a pair; dedupe on `(pair + discriminator)` |
| Reflexion | Judge receives row fields + `MatchContext`, never `pathName` / `whyThisPath`; domain check uses taxonomy function, not `_DOMAIN_GROUPS` |

### 7.2 Live tests

Real Vertex + real Postgres, **reflexion enabled** (`trajectory_reflexion_enabled=True`).
A harness script calls `generate_paths_payload_for_profile` in-process rather than via HTTP, so
internals the API does not return are captured.

**Captured per run:** resolved `level_id` + `confidence` + `method` for both legs · movement +
transition_type · identity-join row ids · tier per candidate · cards (title, timeline, fit,
source, discriminator) · which LLM calls fired and how many · stage latencies · every
degradation flag raised.

#### Edge cases

| ID | Profile | Exercises | Expected after fix |
|---|---|---|---|
| **EC1** | Marketing Analyst → Marketing Manager, 2 yrs | The reported bug | Exact-level match or generated Marketing Manager path. **No CMO / Head of Marketing cards** |
| **EC2** | Novel role (e.g. Sustainability Reporting Analyst → ESG Programme Manager) | Synthesis + alias write-back | Run 1 synthesizes; **runs 2–3 resolve via exact alias, no synthesis call** |
| **EC3** | Junior SWE, 1 yr → CTO in 2 yrs | Seniority overreach, Reality Check nearer goal | Reality check triggers; a real nearer goal is named and selectable |
| **EC4** | Nurse → Investment Banker, 1 yr | Domain switch, zero taxonomy coverage | No confident cards; labelled adjacent or an honest empty state |

EC2's convergence is the strongest single signal in the set: if runs 2–3 re-synthesize, the
alias write-back or `invalidate_taxonomy_cache()` is broken, and that is invisible by any other
means.

#### Consistency — 3 runs per case

| Must be **identical** across runs | May vary |
|---|---|
| Resolved level_ids, confidence, method | Generated stage/milestone wording |
| Movement, transition_type | Reflexion reason strings |
| Identity-join row set, tier assignment | Latency |
| Card count and order when no generation fires | |

Variance in the left column is a defect, not noise. That is the purpose of repeating each case.

#### Report

`docs/trajectory-matching-live-test-report.md` — per case: profile, 3-run table, identical vs
varied, verdict. Run **before** implementation (baseline) and **after**, same harness, so the
report shows the delta. The baseline run is also the first confirmation of the marketing
hypothesis against real data.

### 7.3 Reality Check nearer goal — in scope

Three tests are currently red and encode this feature's intended behaviour, named from real QA
rows:

```
test_nurse_to_neurosurgeon_names_a_real_next_role     suggestedNearTermTargets == []   (want non-empty)
test_qa_to_cto_exposes_heuristic_nearest_as_a_goal    realisticNearestStep == 'N/A'    (want "Senior QA")
test_junior_to_ceo_triggers_reality_check             len(suggested...) == 0           (want >= 1)
```

They call `assess_aspiration_realism(..., catalog_items=[])`, i.e. they assert the nearer goal
must be derivable **without** catalog items. It currently is not. EC3 and EC4 depend on this,
so it is in scope: these three tests going green is part of the definition of done.

### 7.4 Prerequisite — live test access (unresolved)

The live tests cannot run from the current development machine:

- `DATABASE_URL` points at `34.180.7.59:5432/lyftrr`. Connection attempts **time out**.
- That IP appears nowhere in the repo. Terraform defines `lyftrr-staging-pg` and
  `lyftrr-prod-pg`; `infra/terraform/iam.tf:4` states *"DB access is private-IP TCP + password"*,
  yet `34.180.7.59` is a public GCP address.
- No Cloud SQL proxy, bastion, or authorized-network procedure is documented anywhere in
  `docs/` or `infra/`.

**Two things must be settled before any live run**, because synthesis and generation write
permanent rows (`career_trajectories`, `role_levels`, `role_aliases`) and EC2 deliberately mints
a new role:

1. **Confirm the target is non-production.** The database name `lyftrr` carries no environment
   suffix, so it is not self-identifying.
2. **Establish network access** — proxy, allowlist, VPN, or run the harness from an environment
   that already has it.

Until both are settled, only §7.1 can run.

---

## 8. Sequencing

S1 first: every ordinal comparison in the system — including the ceiling already shipped in
`e6d789e` — is unsound until it lands.

```
S1  seniority_rank                    ──┬──► S3  identity/tiers + horizontal bound ──┐
S2a backfill + read level columns     ──┘                                            ├──► S5 identity join
S4  ladder_kind (independent)                                                         │
S2b proficiency threading (independent)                                               │
S8  resolution: vector + LLM tier, MatchContext ───────────────────────────────────────┘
                                                   └──► S6 fit rerank ──► S7 composition ──► S9 reflexion rewire
                                                                                        └──► nearer-goal fix (7.3)
```

Recommended order: **S1 → S2a → S3 → S8 → S5 → S6 → S7 → S9 → S10**, with S2b and S4 landed
independently whenever convenient.

**Scope note:** this is ten workstreams touching resolution, retrieval, generation,
presentation and evaluation. It is too large for a single implementation plan. Expect it to
decompose into at least three: *foundation* (S1, S2a, S2b, S4), *matching* (S3, S5, S6, S7),
and *resolution + evaluation* (S8, S9, S10) — each with its own plan and its own live-test
checkpoint.

Baseline live tests (§7.2) should run **before** S1, once §7.4 is resolved.

Detailed step-by-step breakdown belongs in the implementation plan, not here.
