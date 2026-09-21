# Trajectory matching — live evaluation report

**Branch:** `ai-hotfix`
**Date:** 2026-09-19
**Scope of changes:** `apps/AI/`, `infra/sql/`, `docs/` only. **`apps/frontend`, `apps/backend` and `libs` are unchanged — 0 files.**

---

## 1. What this branch fixes

A Riser asking **"Marketing Analyst → Marketing Manager in 2 years"** received three cards — *Head of
Marketing* (3–4 yrs) and two identical *Chief Marketing Officer* (4–7 and 8–12 yrs) — all scored 67%,
one with a reason describing a finance-team-leadership transition.

Ten root causes were identified. The one that produced the reported screenshot was **not** the
seniority/ordinal pathology first suspected: `assess_bff_retrieval_sufficiency` resolved both role legs
but referenced only `roles.target` — `roles.start` appeared nowhere in the function. With the start leg
unresolved, `classify_movement` returned `UNKNOWN`, `filter_catalog_by_movement` returned the candidate
pool **untouched**, and the gate then applied rank and fit checks to candidates that had been vetted by
nothing. Target resolved, so no LLM fallback fired — which is why the screenshot shows no 100% card.

---

## 2. Test environment

| | |
|---|---|
| Database | local `pgvector/pgvector:pg16` container, `localhost:55432/lyftrr` |
| Schema | 83 Node/Drizzle migrations + all 15 `infra/sql` migrations |
| Seed | role taxonomy (11 curated levels), `role_level_skills` (57 rows), `sample_trajectories.json` (5 rows) |
| Fixture | synthetic marketing ladder (4 levels) + 4 marketing trajectories, modelled as `synthetic_level_writer` really builds them — one track per function, ordinals in **synthesis insertion order** |
| LLM | **real** Vertex `gemini-3.8-flash` via `GOOGLE_CLOUD_LOCATION=global` |
| Embeddings | **real** Vertex `text-embedding-004`, 768 dims |
| Web search | **real** Exa (reflexion grounding) |

The fixture's ordinals deliberately contradict seniority — CMO holds `ordinal=1` while being the most
senior role — because that is what the real synthesis path produces.

---

## 3. Headline result

Measured through the production code path (`retrieve_merged_paths_with_context`), verified
independently of the implementing agent:

| | before | after |
|---|---|---|
| `Marketing Analyst → Marketing Manager` (the ask) | 88.0 | **77.5** |
| `Marketing Analyst → Head of Marketing` (one rung above) | 70.6 | **46.9** |
| **separation** | **17.4** | **30.6** |
| `Marketing Analyst → Chief Marketing Officer` ×2 | carded | **filtered, never carded** |

Both CMO rows are rejected before card composition and passed to generation as near-miss hints.

---

## 4. What was validated live

| Area | Result |
|---|---|
| Migrations `013`/`014`/`015` | apply cleanly against a realistic schema; **idempotent over 3 consecutive runs**, 0 failures |
| Migration `014` seniority backfill | recovered true seniority from `role_level_synthesis.raw_response.ordinal_hint` — ordering correct while `ordinal` stays scrambled (2/4/3/1). No re-synthesis, no LLM spend |
| Taxonomy loader, Postgres path | executes — `taxonomy loaded from postgres level_count=15` |
| Level-id backfill script | 9 candidates → 8 resolved both legs, 1 unresolved and **reported rather than guessed** |
| Unresolved-start gate | `sufficient=False  reason=unresolved_movement_passthrough` → routes to generation (previously `sufficient=True` and served the unfiltered pool) |
| Role resolution stability | 30 titles, **no `level_id` and no `method` changed** across the proficiency work |
| Reflexion | **fired for real**: Rule 1 ran (`related=true`, `judge_unavailable=false`), Exa executed 4 queries × 3 results, retry loop did not engage, zero violations |
| Domain inference tier | verified reachable — Brand Manager / Growth Lead / Demand Gen / RevOps return `UNKNOWN` at tier 1, and a live `_llm_domain_match("Brand Manager", …)` returned `same_domain=True` |
| Fit leg | **first live execution**, all `fit_source=embedding` |
| Test suite | 9 pre-existing failures / 793 passing (mock providers) |

### 4.1 Fit leg — inversion test

Holding everything constant and flipping only `career_ambition`:

```
row                              ANALYTICS    BRAND    delta
manager (analytics/first-mgmt)       76.55    70.50    -6.04
head    (brand/agency/board)         71.91    75.03    +3.12
cmo_a   (exec P&L/org scope)         70.26    75.76    +5.50
cmo_b   (long-horizon exec)          64.91    73.77    +8.86

head minus manager, analytics : -4.64
head minus manager, brand     : +4.53
SWING                          : +9.17   (ordering fully inverts)
```

Monotone in the correct direction, and fit is the **only** leg that responds to `career_ambition` —
identity and readiness are structurally blind to it.

### 4.2 Fit is scoped to within-tier, not blended

An A/B showed the global blend was actively harmful — a near-flat leg dilutes a sharply discriminating
one:

```
fit weight 0.2   manager 75.3   head 49.8   gap 25.5
fit weight 0     manager 77.5   head 46.9   gap 30.6
```

Fit is therefore an **ordering signal within a tier**, never a blended term. Two proofs:

- **Within-tier:** `cmo_a`/`cmo_b` share a target level → identical identity (30.00) and readiness
  (0.00), combined an **exact 18.75 tie**. Fit alone (70.26 vs 64.91) orders them.
- **Cross-tier:** under the brand ambition fit prefers `head` (75.03 > 70.50), yet `manager` still
  ranks first and the blended columns are **byte-identical across both ambitions**. Preference never
  overturns the stated ask.

---

## 5. What was NOT validated

1. **The real production catalog and taxonomy.** Everything above ran against a local DB seeded with
   5 sample rows plus a hand-authored marketing fixture. No production data was read.
2. **Whether the reported bug takes the vertical or horizontal path in production.** The fixture places
   all marketing roles in one synthetic track, so the move classified `VERTICAL`. If production splits
   `marketing_ic` from `marketing_mgmt`, it classifies `HORIZONTAL` — and `filter_horizontal` was the
   **only unbounded filter** until `7801aa3`. Settle it with:
   ```sql
   SELECT track_id, count(*) FROM role_levels WHERE track_id ILIKE '%market%' GROUP BY 1;
   ```
   One track ⇒ the vertical ceiling caught it. Two ⇒ `7801aa3` is the commit that actually fixes it.
3. **The five new card fields.** `identityPct`, `readinessPct`, `fitPct`, `matchTier`,
   `readinessSource` are emitted by the AI service and **dropped by the Node backend** —
   `parseAiPaths` hand-picks keys by name into DB columns, so unknown keys are silently not copied.
   Nothing 500s; the data simply does not reach the frontend. Carrying it through needs a contract
   change, a parse change, new DB columns and a read-back — a backend migration, not a passthrough.
4. **Frontend behaviour.** Deliberately untouched; `matchScorePct` keeps its existing meaning and is
   emitted on every card type including stubs.
5. **The EC1–EC4 live-test plan** in `trajectory-matching-design.md` §7.2 — blocked on production
   database access.

---

## 6. Open decisions

| # | Decision | Why it matters |
|---|---|---|
| 1 | `trajectory_bff_min_profile_fit = 60.0` | Shifted **twice** today in opposite directions (global blend raised scores; removing fit lowered them) and recalibrated neither time. Head now sits at 46.9, so the gate fires more often → more LLM generation |
| 2 | Frontend `matchColor()` bands | Calibrated against a scale that has changed shape twice |
| 3 | `trajectory_reflexion_enabled` code default is `False` | `.env` sets it true, so any environment without that line runs without reflexion |
| 4 | `identity_weight` / `readiness_weight` | Now a two-term mean — only the ratio matters; collapsible to one setting |
| 5 | Unstated proficiency | Now inferred from the resolved current level with a floor of 1. BARS will recalibrate |
| 6 | `009_profile_role_resolution.sql` | Creates `career_trajectory_skills` / `skill_label_unmapped` in a **reduced shape**; `015` restores the full one. Worth making `009` defer |
| 7 | Database identity | `34.180.7.59` was never confirmed as non-production |

---

## 7. Notes for whoever runs this next

- **The test suite needs mock providers.** With the repo `.env` and no overrides it reports **18**
  failures, not 9 — reflexion and real providers engage:
  ```
  LLM_CHAT_PROVIDER=mock  LLM_EMBEDDING_PROVIDER=mock  LLM_TRACING_ENABLED=false
  TRAJECTORY_REFLEXION_ENABLED=false
  ```
- **`GOOGLE_CLOUD_LOCATION` must be `global`** for real chat calls. `gemini-3.8-flash` 404s on
  `us-central1`, and no `GEMINI_FALLBACK_CHAT_MODEL` is configured to catch it.
- **`docker-entrypoint.sh` applies `infra/sql` from a hardcoded list.** Adding a file to that directory
  does nothing unless the script is edited too. This has already caused one silent gap
  (`008_taxonomy_and_trajectory_skill_links.sql`, never applied, rescued as `015`).
- Nine test failures pre-date this branch; three are `aspiration_realism` nearer-goal tests, scheduled
  separately.
