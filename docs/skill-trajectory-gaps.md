# Skill ↔ trajectory gaps

Findings from reviewing the AI implementation against [`improvements.md`](./improvements.md)
("Skills as soft signal" + "LLM fallback" sections). Scope: how skills participate in role
resolution, trajectory matching, and persistence today — and where the normalized skill layer
the design proposes does **not** yet exist.

**Reviewed:** 2026-06-16 · **Code refs** are `file:line` at time of review (branch `develop`).

---

## TL;DR

- **Trajectories are persisted; skills are not (as a normalized layer).** LLM-generated
  trajectories are written back to the catalog (`career_trajectories`) with embeddings and
  reused. The proposed normalized skill-relationship tables (`role_level_skills`,
  `career_trajectory_skills`) exist in DDL but are **empty and referenced by zero Python code.**
- **No normalized skill layer is used to resolve or match roles/trajectories.** Role resolution
  is title-alias only; trajectory matching is title-fuzzy + hybrid text/embedding + movement
  filter. Skills enter only as free-text fuzzy hints and display-only gap counts.
- **`score_trajectory_for_profile()` does touch skills — but not the user's skills, and not as
  structured overlap.** It fuzzy-matches the user's *target title* against the catalog row's
  target-skill *name strings*.
- **The LLM fallback is one-shot and ungrounded — not agentic, no web search.** The desired state
  is a grounded generation agent (with reviewable source links) + a reflection agent that verifies
  it. See [Gap 6](#gap-6--llm-fallback-is-one-shot-and-ungrounded-no-agentic-generationverification).

---

## Two trajectory layers (context)

| Layer | Where | Tables | Persisted by LLM fallback? |
|-------|-------|--------|----------------------------|
| **Normalized / catalog** | AI service (`infra/sql`, Postgres) | `career_trajectories` (embedded, searchable) | **Yes** — `upsert_trajectory_document(... is_generated=True)` |
| **User-level (chosen + frozen)** | Node backend (Drizzle) | `user_trajectories`, `trajectory_stages`, `trajectory_milestones`, `trajectory_skills`, `trajectory_path_options` | No — only populated when a user selects/freezes a path card |

LLM-generated paths land in the **shared catalog** immediately (discoverable by any user via
fingerprint dedup or hybrid search). They become a **user trajectory** only when that user picks
and freezes the card, at which point Node copies `document.stages[]` etc. into the Layer-1 tables.

---

## Gap 1 — No populated normalized skill layer

The design (`improvements.md` §"Skills as soft signal", S0) calls for `role_level_skills`
(each `level_id` → expected skills with `importance` core/nice_to_have + `proficiency`) and
`career_trajectory_skills` as the structured layer for resolution + matching.

**Status: schema-only, dead.**

- `role_level_skills` defined at `infra/sql/008_taxonomy_and_trajectory_skill_links.sql:98-111`.
- `career_trajectory_skills` defined in the same migration.
- **Zero references** to `role_level_skills` anywhere in `apps/AI/app` or `apps/AI/scripts`
  (verified by grep). No seed data, no loader query, no backfill.
- A skills *vocabulary* table **does** exist and is real — `skills` (backend-owned, ~catalog of
  keys like `python`, `system_design`). That is the only normalized skill data actually used,
  and only as a key list — not as a role/trajectory→skill relationship.
- Catalog trajectory skills today live **only as free-text strings in
  `career_trajectories.document` JSON** (`target_role.key_skills[].skill`,
  `stages[].skills_to_acquire[].skill_name`) — not normalized to `skills.key`, not embedded,
  not in a searchable skill layer analogous to the trajectory embeddings.

**Implication:** the `008` migration carries forward-looking schema for skill work that is not
yet coded. Remote `006_role_taxonomy.sql` (3 taxonomy tables + FK columns) is all the current
code actually reads.

---

## Gap 2 — Role resolution ignores skills

Design (S1): `resolve_role_with_skills(title, skills, years) → level_id, confidence`, combining
title alias match + skill overlap + YoE guardrail.

**Status: missing.** Resolution is `taxonomy/loader.lookup_level(text)` — normalize → **exact
alias** match only. `resolve_profile_roles()` returns `(start, target)` levels with **no
confidence score** and **no skill signal**. No `role_resolution.py`.

---

## Gap 3 — Trajectory matching has no structured skill-overlap leg

Design (S2): a skill-overlap rerank leg measuring fit to the **start** level (am I ready to
begin?) and **target** level (does this path close my gaps?), weighted by importance, merged
with the hybrid score.

**Status: missing as a structured leg.** What exists in `score_trajectory_for_profile()`
(`bff_trajectory_catalog.py:159-199`):

```
base = (fuzzy(user.current_role, start_fields)
        + fuzzy(user.target_role, target_fields)) / 2   # _best_wratio
     + industry / transition_type / vertical_exact_target boosts
```

- `target_fields` includes `_target_skill_strings(item.document)`
  (`bff_trajectory_catalog.py:176`, `148-156`) → the **catalog row's** `target_role.key_skills`
  *name strings*.
- So catalog skill **strings** are part of the bag the user's **target title** is fuzzy-matched
  against. That is the entire skill contribution to the score.

What this is **not**:
- The user's own `profile.skills` are **not** in this function.
- It is fuzzy **string** matching, not set overlap — no core/nice weighting, no proficiency, no
  "skills I have vs skills this level requires."

Where `profile.skills` actually reach (not ranking):
- **Retrieval query text** — appended as `"skills <list>"` to the hybrid search query
  (`bff_trajectory_catalog.py:97-98`); influences *which* candidates are retrieved.
- **Display only** — `_skill_gap_count` (`272-282`) and `skillGaps` (`807+`) compare catalog
  target skills vs profile skills for UI; not fed into ranking.

**Reconciliation:** "skills are used in `score_trajectory_for_profile()`" (true — catalog target
skill strings) and "skills aren't a normalized matching signal" (also true — user skills /
structured overlap absent) describe the same code at different altitudes.

---

## Gap 4 — Readiness assessment not implemented

Design (S3): `assess_readiness(profile, start_level, target_level)` producing two buckets
(current-role readiness = missing **core** for start level; transition readiness = missing core
for target level), driving milestone/skill personalization.

**Status: missing.** No `skill_readiness.py`.
`map_catalog_document_to_milestones_payload()` (`bff_trajectory_catalog.py:743+`) copies catalog
stages largely verbatim and computes a flat `skillGaps` list by name comparison — no core-vs-
nice gating, no prepend/reorder by readiness, no "already acquired" marking.

---

## Gap 5 — LLM fallback persists trajectories but not skills

LLM fallback for **trajectories** is wired and persists (good):
`generate_path_cards_for_profile` → `_try_llm_catalog_fallback` (`bff_trajectory_catalog.py:614`)
→ `ensure_catalog_entry_for_query` → `upsert_trajectory_document(... is_generated=True)`
(`trajectory_catalog_fallback.py:97`). Generated rows get embeddings + tsv, level_ids linked,
and a `profile_fingerprint` for reuse.

But for **skills** (design S4):
- `profile.skills` are **not** passed into the generation prompt (`trajectory_generation.py`
  `_profile_prompt` includes levels + movement, not skills).
- Generated `key_skills` / `skills_to_acquire` are **not normalized** to `skills.key` and **not
  written** to `career_trajectory_skills`.
- No readiness context in the prompt.

---

## Gap 6 — LLM fallback is one-shot and ungrounded (no agentic generation/verification)

The trajectory-generation fallback is a **single-shot, single-turn completion** — not an agent.

**Current state:**
- `generate_trajectory_from_profile()` (`trajectory_generation.py:142`) makes exactly one
  `chat.complete(messages, temperature=0.35)` call (`:156`), parses the returned string as JSON,
  and finalizes it. No tool loop, no follow-up turns, no verification pass.
- The `ChatProvider.complete(messages, **kwargs) -> str` interface (`llm/base.py:16-20`) returns
  a plain string — **no tools/function-calling channel**.
- **No web search / grounding / external lookup** anywhere in `apps/AI/app/llm` or the generation
  module (verified by grep: no `web_search`, `tool_use`, `tools=`, `grounding`, etc.).
- Context is whatever is stuffed into the prompt up front (`_profile_prompt`, `:115`): roles,
  industry, ambition, movement class, taxonomy level ids, up to 6 near-miss catalog titles. Output
  is produced purely from the model's **parametric knowledge**.
- Rows are marked low-confidence (`data_confidence_score: 0.35`,
  `source_attribution: ["AI-generated on demand"]`, `:39-42`) — the right instinct, but there is
  nothing behind the content to review.

Shape today:

```
prompt (static context) → 1× LLM completion → parse JSON → schema-validate/repair → embed + persist
```

This is consistent with `improvements.md` anti-pattern #5 ("Treating FastAPI as a generic 'agent'
… if true agentic behavior is needed, design explicitly: tools, state, tracing").

**Desired architecture (implementation gap):**

Move fallback generation from one-shot to an explicit two-agent loop:

| Agent | Responsibility | Requirements |
|-------|----------------|--------------|
| **Trajectory-generation agent** | Author the catalog trajectory | **Grounded** — must use retrieval/web-search tools and emit **explicit source links** (per stage / milestone / skill claim) that a human can open and review. Not parametric-only. |
| **Reflection / verification agent** | Independently verify what the generation agent produced | Check factual claims against the cited links, validate stage/skill plausibility and internal consistency, confirm citations actually support the claim; accept / revise / reject before persist. |

Key properties this needs that don't exist today:
- **Tool-use channel** in `ChatProvider` (function-calling / tool results), replacing the
  `-> str` single-shot contract.
- **Grounding tools** (web search and/or catalog/RAG retrieval) wired into the generation agent.
- **Citations as first-class data** — explicit reviewable links stored on the generated document
  (and surfaced in `source_attribution` instead of the static `"AI-generated on demand"`).
- **A verification pass** that gates persistence: only verified trajectories get
  `upsert_trajectory_document(... is_generated=True)`; failures are rejected or queued for review.
- **Tracing/state** across the generate → reflect → revise turns for observability.

Until this lands, fallback quality is bounded by the base model's career knowledge and is
**unverifiable and uncitable** — which is why generated rows carry a fixed low confidence score.

## Gap 7 — No taxonomy assist (taxonomy never grows from misses)

`improvements.md` (LLM-fallback section, ~lines 477–504) proposes a **taxonomy assist** step:
when a role text resolves to **no** existing level (a taxonomy *miss*), an LLM proposes how to
**extend the taxonomy**, routed to a **human editorial queue** (no auto-merge in v1).

**Status: missing.** No endpoint, service, or queue. An unknown target role just trips the
`UNKNOWN_TARGET_ROLE` gate and generates a one-off trajectory — the taxonomy learns nothing, so
the next user with the same role text hits the same miss.

**This is not the same as skill-based role resolution (S1).** They start from the same input (a
typed role) but sit on opposite sides of the taxonomy:

| | Role resolution (Gap 2 / S1) | Taxonomy assist (this gap) |
|---|------------------------------|----------------------------|
| Direction | **Reads** taxonomy | **Grows** taxonomy |
| Runs | Every request | Only on a miss |
| Input | Title (+ skills, soft) | Title + top-N near-miss matches + profile |
| Output | Existing `level_id` + confidence | Proposed change to the taxonomy |
| Commit | n/a (read-only) | **Human editorial review**, no auto-write v1 |
| Purpose | Classify *this* user | Improve coverage for *future* users |

Proposed actions (from the doc):

```
{ action: "add_alias",    level_id, alias }                        // e.g. "MTS" → product_ic_eng.sde_3
{ action: "propose_level", track_id, canonical_title, aliases[] }  // genuinely new role family
```

**Why it matters:** it's the feedback loop that keeps alias/level coverage current **without code
deploys** — the direct antidote to the `query_normalize.py` "deploy-to-extend / drift" debt. Skills
may help *resolution* disambiguate; taxonomy assist is title/alias-centric **curation**, gated by
human review.

---

## Status summary

| Phase (improvements.md) | Item | Status |
|---|---|---|
| S0 | Seed `role_level_skills`; normalize catalog skills → `skills.key` | ❌ schema only, empty, unreferenced |
| S1 | Soft role score (title + skills + YoE) → `level_id, confidence` | ❌ missing (`resolve_role_with_skills`) |
| S2 | Skill-overlap rerank leg in path-card matching | ❌ missing (only fuzzy string contribution) |
| S3 | Readiness buckets → personalized milestone/skill payload | ❌ missing (`skill_readiness.py`) |
| S4 | Pass skills + readiness into LLM fallback; normalize output skills | ⚠️ partial (levels passed, skills not) |

---

## What each gap needs to hook into

- **S0:** seed `role_level_skills` for IC + EM tracks; map catalog free-text skills →
  `skills.key`; load alongside levels in `taxonomy/loader.py`.
- **S1:** new `role_resolution.py`; consumed where `resolve_profile_roles()` is called
  (`bff_trajectory_catalog.py:357`).
- **S2:** add a skill-overlap score (user `profile.skills` ∩ `role_level_skills[start/target]`,
  importance-weighted) and merge it in `_merged_sort_key` / `score_trajectory_for_profile`
  (`bff_trajectory_catalog.py:159-216`).
- **S3:** `skill_readiness.py`; consumed in
  `map_catalog_document_to_milestones_payload()` (`bff_trajectory_catalog.py:743+`).
- **S4:** add `profile.skills` + readiness to `_profile_prompt`
  (`trajectory_generation.py`); normalize generated skills and persist to
  `career_trajectory_skills`.

---

## Related

- [Architecture improvements](./improvements.md) — source design (note: its "Last updated"
  predates much of the taxonomy/retrieval/fallback work that is now built).
- [Skills, roles & trajectories data model](./data-model-skills-roles-trajectories.md)
- DDL: `infra/sql/008_taxonomy_and_trajectory_skill_links.sql` (carries the unused skill tables)
