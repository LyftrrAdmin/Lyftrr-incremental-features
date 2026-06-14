# Implementation methodology & sequence: trajectory intelligence + matching

**Status:** Build guide (design-level sequencing — no code)
**Last updated:** 2026-06-14
**Spans:** [role profiles & proficiency](./data-model-role-profiles-and-proficiency.md) · [adaptive questionnaire](./adaptive-baseline-questionnaire.md) · [milestone outcomes & activities](./data-model-milestone-outcomes-activities.md) · [lifter matching](./data-model-lifter-matching.md) · [reputation & reliability](./data-model-reputation-reliability.md) · [skills/roles/trajectories](./data-model-skills-roles-trajectories.md) · [improvements](./improvements.md) · `infra/sql/006_taxonomy_and_trajectory_skill_links.sql`

---

## Purpose

The design docs each describe *one* piece. This is the **build order** — the dependency-ordered sequence and the methodology to follow — so implementation proceeds foundation-first without rework. It does not redesign anything; it sequences what's already designed.

---

## Methodology (principles that apply to every phase)

1. **Foundation-first.** Activate the taxonomy + skill-normalization layer before anything that reads it. Nothing level-aware or readiness-aware works until roles resolve and skills are normalized.
2. **Additive, reversible migrations.** `006` is all `IF NOT EXISTS` / nullable FK; backfills are **idempotent and re-runnable**; `document` JSONB stays the source of truth until backfilled. No destructive cutover.
3. **Compute-once caching.** Per-catalog-trajectory derivations (skill normalization, Gap-4 milestone/activity derivation, Gap-3 `(skill × domain)` anchors) run **at ingest/backfill and are version-invalidated** — never per request/user.
4. **Grounded LLM, structured I/O.** Every LLM use (questionnaire, anchors, milestone derivation, matching fallback) is **structured-in / structured-out**, validated to typed fields, and never asserts market facts.
5. **Structured/deterministic before ML.** Ship the structured v1 (matching = exact coverage; questionnaire = grounded loop), then add embeddings / factorization / SLM polish as **eval-gated** enhancements.
6. **Independently deployable phases.** Each phase adds standalone value and can ship alone.
7. **Editorial queue + human-in-loop.** Unmapped skills and LLM-proposed taxonomy/promotions go to a queue, not silent prod writes.
8. **Verify with eval.** Retrieval@k for matching; readiness/derivation spot-checks against a small labelled set before trusting outputs.
9. **Monotonic enhancement / decoupled tracks.** Ship a component's minimal core, then let later phases lift its quality **without hard coupling**. Matching is the prime example: it runs on the standard skill taxonomy alone and improves automatically as role taxonomy, reputation, promotion, and granular activities land — none of which it *blocks on*.

---

## Dependency map

```
   ┌─ P0a ─ Skill taxonomy + normalization ─┐   (skills catalog EXISTS; normalize
   │  lifter + trajectory skills → keys     │    lifter & trajectory skills to keys)
   └───────────────┬────────────────────────┘
                   │  (enough on its own for matching's skill leg)
        ┌──────────┼───────────────────────────────────────────────┐
        ▼          ▼                                                 ▼
 ┌────────────┐  ┌─ P0b ─ Role taxonomy + rich promotion +    ┌──────────────────────────┐
 │ Gap 4a:    │  │  role resolution ──────────────────┐       │ Phase 4 — MATCHING v1      │
 │ milestone→ │  └──────────────┬─────────────────────┘       │ (needs only P0a + lifter_  │
 │ skill map  │                 ▼                              │  skills + a skill input)   │
 └─────┬──────┘   ┌──────────────────────┐                    │  ▲ enhances ← P0b(journey),│
       │ feeds    │ Phase 1 — Baseline +  │                    │  P3(reputation), promotion,│
       └─────────►│ readiness (Gap 3)     │                    │  Gap 4a/4b — none blocking │
         matching └──────────┬────────────┘                    └──────────────────────────┘
                             ▼                                            ▲ (overlay)
                  ┌──────────────────────┐         ┌──────────────────────┴───────────────┐
                  │ Phase 2 — Gap 4b:      │         │ Phase 3 — Reputation & reliability    │
                  │ activities + outcomes  │         │ (PARALLEL; independent)               │
                  │ + rollup → roadmap     │         │ sessions lifecycle · feedback · user_ │
                  └──────────┬─────────────┘         │ reputation (cold-starts gracefully)   │
                             ▼                        └───────────────────────────────────────┘
                  ┌──────────────────────┐
                  │ Phase 5 — Enhancements │  (eval-gated, after each base ships)
                  └──────────────────────┘
```

**Matching is not downstream of the riser-intelligence loop.** It needs P0a + `lifter_skills` + a skill input (Gap 4a mapping or explicit request), and gets monotonically better as P0b/P3/promotion/4b land.

---

## Sequence

### Phase 0a — Skill taxonomy + normalization *(light; partly already exists)*
The minimal foundation. Part of **Gap 1**.

- `skills` catalog **already exists**; `lifter` `expertise_areas` are **already resolved to keys**.
- Normalize trajectory skill strings (`key_skills`, `stages[].skills_to_acquire`) → `skills.key` via the shared resolver (`career_trajectory_skills` overlay); unmapped → editorial queue.
- Add `lifter_skills` (denormalize keyed expertise into rows).

**Ships:** skills are keys on both the lifter and trajectory sides — **enough for matching's skill leg** and for Gap 4a. **This unblocks the matching track immediately.**

### Phase 0b — Role taxonomy + rich promotion + resolution *(heavier)*
The rest of **Gap 1 + Gap 2** ([role profiles & proficiency](./data-model-role-profiles-and-proficiency.md)).

- Apply the role taxonomy from `006`; seed `role_tracks` / `role_levels` / `role_aliases`; seed `role_level_skills`.
- Backfill: promote rich role fields (salary/company/education/AI-risk) into role-profile nodes.
- Add `user_skills` (0–3); role-resolution service (text → `level_id`, cache on profile).

**Ships:** queryable role profiles + resolvable roles → unblocks `journey_fit` and readiness. **Risk:** backfill coverage / unmapped-skill volume.

### Gap 4a — Milestone→skill mapping *(decoupled, early; feeds matching)*
The cheap slice of Gap 4, split out: derive each milestone's skill set (LLM, grounded in the stage's normalized skills). **No activities, no outcomes, no rollup.** Lets a Riser's milestone be expressed as skill keys for matching well before the full activity layer exists. Needs only P0a.

### Phase 1 — Baseline + readiness *(needs P0b)*
Implements **Gap 3** + the readiness compute ([questionnaire](./adaptive-baseline-questionnaire.md), readiness in [Gap 1+2 Approach](./data-model-role-profiles-and-proficiency.md)).

- Baseline questionnaire (grounded QnA, BARS, `(skill × domain)` cached anchors, skip-known loop) → writes `user_skills` + intent/constraint fields.
- Readiness compute + cache (gap vs resolved role `role_level_skills`).

**Ships:** a user skill baseline + readiness driving roadmap emphasis. **Decision:** replace vs layer onboarding.

### Phase 2 — Milestone activities + outcomes + adaptive roadmap *(needs P0b + readiness + Gap 4a)*
Implements **Gap 4b** ([milestone outcomes & activities](./data-model-milestone-outcomes-activities.md)) — the activity/outcome layer on top of the Gap-4a mapping.

- Catalog derivation + cache: activities (from `recommended_actions`, skill-tagged against the 4a milestone skill set).
- Per-user `trajectory_activities` (copy-on-select); per-skill rollup → `user_skills` → readiness recompute → roadmap re-emphasis.

**Ships:** trackable weekly-cadence roadmap + the readiness *update* loop closed. **Note:** denser signal = the retention fix. Also feeds matching finer skill targeting (non-blocking).

### Phase 3 — Reputation & reliability *(PARALLEL — independent of P0–P2)*
Implements [reputation & reliability](./data-model-reputation-reliability.md).

- `sessions` lifecycle + attribution columns; `session_feedback`; `user_reputation` + recompute job; cold-start handling.

**Ships:** bidirectional reputation/reliability + decision-time history. Can be built alongside the Phase 0–2 track.

### Phase 4 — Lifter matching v1 *(early/parallel; needs only P0a + a skill input)*
Implements [lifter matching](./data-model-lifter-matching.md) v1 (structured). **Not gated behind P1/P2.**

- **Minimal core:** `lifter_skills` (P0a) + the Riser's needed skills (Gap 4a mapping or explicit request) → structured exact-coverage matching. Ships value on its own.
- **Progressive enhancers (each non-blocking, lift quality as they land):** `journey_fit` ← P0b role taxonomy; reputation/reliability overlay ← P3 (cold-starts gracefully); richer role context ← P0b promotion; finer skill targeting ← Gap 4b activities.

**Ships:** "find a Lifter for these gap skills" — early, then auto-improves. **Decision:** require-all vs coverage-ranked.

### Phase 5 — Enhancements *(eval-gated, after each base ships)*
- Matching embeddings (v1.1) → factorization (v2); questionnaire SLM rephrasing (v1.1).
- Switch-retrieval depth / bridge paths; growth flywheel (promotion pipeline + outcome calibration); region signal.

Each is gated on its base shipping **and** an eval showing the simpler version underperforms.

---

## Critical path vs parallel

- **Shared prerequisite:** P0a (skill taxonomy + normalization) — light, partly already exists.
- **Critical path (riser intelligence loop):** P0a → P0b → P1 → P2.
- **Matching track (independent, early):** P0a + Gap 4a → P4. Runs in **parallel** with the riser loop and **auto-improves** as P0b (`journey_fit`), P3 (reputation), promotion, and 4b (activities) land — none of them block it.
- **Reputation track (independent):** P3 runs alongside everything; matching consumes it as a graceful overlay when ready.
- **P5** strictly follows its base phase + eval.

---

## Cross-cutting workstreams (not phase-bound)

- **Taxonomy + skill curation** — ongoing editorial (role tracks/levels/aliases, `role_level_skills`, unmapped-skill resolution).
- **Eval harness** — labelled sets for matching retrieval@k and readiness/derivation spot-checks.
- **LLM/embedding provider standardization** in the AI service (reused by questionnaire, anchors, milestone derivation, matching fallback).

---

## Open product decisions to resolve before/at build

Collected from the design docs — none block design, all surface at build:

- Replace vs layer the baseline onboarding (Gap 3).
- `role_level_skills` seeding source; anchor-review ownership (Gap 1 / Gap 3).
- Salary refresh cadence (Gap 1).
- Self-marked activity completion trust / assessment validation (Gap 4).
- "Require all" vs coverage-ranked default (matching).
- Reputation penalty symmetry + decay (reputation).

---

## Revision log

| Date | Change |
|------|--------|
| 2026-06-14 | Initial build guide: methodology principles + dependency-ordered phases (P0 foundation → P1 baseline/readiness → P2 milestone activities → P3 reputation parallel → P4 matching → P5 enhancements); critical path, parallelism, cross-cutting workstreams, open decisions |
| 2026-06-14 | **Decoupled matching.** Split P0 → P0a (skill taxonomy + normalization, unblocks matching) / P0b (role taxonomy + promotion + resolution); split Gap 4 → 4a (milestone→skill mapping, early) / 4b (activities + outcomes); reframed matching as an early parallel track needing only P0a, with `journey_fit`/reputation/promotion/activities as non-blocking monotonic enhancers; added principle 9 |
