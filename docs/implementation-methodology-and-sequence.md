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

---

## Dependency map

```
                 ┌─────────────────────────────────────────────┐
                 │ Phase 0 — FOUNDATION (critical path)         │
                 │ apply 006 · seed taxonomy + role_level_skills │
                 │ backfill skill-normalization + promote roles  │
                 │ add user_skills · role-resolution service     │
                 └───────────────┬───────────────┬──────────────┘
                                 │               │
              ┌──────────────────┘               └───────────────┐
              ▼                                                   ▼
   ┌──────────────────────┐                          ┌────────────────────────┐
   │ Phase 1 — Baseline +  │                          │ Phase 4 — Lifter        │
   │ readiness (Gap 3)     │                          │ matching v1             │
   │ questionnaire→user_   │                          │ (needs P0 + P3)         │
   │ skills · readiness     │                          └────────────────────────┘
   └──────────┬────────────┘                                       ▲
              ▼                                                     │
   ┌──────────────────────┐         ┌──────────────────────────────┘
   │ Phase 2 — Milestone    │        │ Phase 3 — Reputation & reliability
   │ outcomes + activities  │        │ (PARALLEL to P0–P2; independent)
   │ (Gap 4) → roadmap      │        │ sessions lifecycle · session_feedback · user_reputation
   └──────────┬────────────┘        └──────────────────────────────
              ▼
   ┌──────────────────────┐
   │ Phase 5 — Enhancements │  (eval-gated, after each base ships)
   │ embeddings/factorize · │
   │ SLM polish · switch     │
   │ retrieval · flywheel ·  │
   │ region                  │
   └──────────────────────┘
```

---

## Sequence

### Phase 0 — Foundation *(critical path; everything below needs it)*
Implements **Gap 1 + Gap 2** ([role profiles & proficiency](./data-model-role-profiles-and-proficiency.md)).

- Apply `006` (taxonomy tables, `role_level_skills`, `career_trajectory_skills` overlay, level FKs, `resolved_*_level_id`, editorial queue).
- Seed `role_tracks` / `role_levels` / `role_aliases`; seed `role_level_skills` from promoted role `key_skills`.
- Backfill: promote rich role fields (salary/company/education/AI-risk) + normalize all document skill strings → `skills.key` (unmapped → editorial queue).
- Add `user_skills` (0–3 scale).
- Role-resolution service (text → `level_id`, cache on profile).

**Ships:** queryable role profiles, normalized skills, resolvable roles, an empty-but-ready `user_skills`. **Risk:** backfill coverage / unmapped-skill volume.

### Phase 1 — Baseline + readiness *(needs P0)*
Implements **Gap 3** + the readiness compute ([questionnaire](./adaptive-baseline-questionnaire.md), readiness in [Gap 1+2 Approach](./data-model-role-profiles-and-proficiency.md)).

- Baseline questionnaire (grounded QnA, BARS, `(skill × domain)` cached anchors, skip-known loop) → writes `user_skills` + intent/constraint fields.
- Readiness compute + cache (gap vs resolved role `role_level_skills`).

**Ships:** a user skill baseline + readiness driving roadmap emphasis. **Decision:** replace vs layer onboarding.

### Phase 2 — Milestone outcomes + activities + adaptive roadmap *(needs P0 + readiness)*
Implements **Gap 4** ([milestone outcomes & activities](./data-model-milestone-outcomes-activities.md)).

- Catalog derivation + cache: milestone→skill set, activities (from `recommended_actions`, skill-tagged).
- Per-user `trajectory_activities` (copy-on-select); per-skill rollup → `user_skills` → readiness recompute → roadmap re-emphasis.

**Ships:** trackable weekly-cadence roadmap + the readiness *update* loop closed. **Note:** denser signal = the retention fix.

### Phase 3 — Reputation & reliability *(PARALLEL — independent of P0–P2)*
Implements [reputation & reliability](./data-model-reputation-reliability.md).

- `sessions` lifecycle + attribution columns; `session_feedback`; `user_reputation` + recompute job; cold-start handling.

**Ships:** bidirectional reputation/reliability + decision-time history. Can be built alongside the Phase 0–2 track.

### Phase 4 — Lifter matching v1 *(needs P0 + P3)*
Implements [lifter matching](./data-model-lifter-matching.md) v1 (structured).

- `lifter_skills` (normalize expertise → keys); structured exact-coverage matching + taxonomy `journey_fit` + live reputation/reliability overlay.

**Ships:** "find a Lifter for these gap skills." **Decision:** require-all vs coverage-ranked.

### Phase 5 — Enhancements *(eval-gated, after each base ships)*
- Matching embeddings (v1.1) → factorization (v2); questionnaire SLM rephrasing (v1.1).
- Switch-retrieval depth / bridge paths; growth flywheel (promotion pipeline + outcome calibration); region signal.

Each is gated on its base shipping **and** an eval showing the simpler version underperforms.

---

## Critical path vs parallel

- **Critical path (riser intelligence loop):** P0 → P1 → P2.
- **Parallel:** P3 (reputation) runs alongside P0–P2 with no shared dependency.
- **Join:** P4 (matching) needs **both** P0 (skills/taxonomy) and P3 (reputation overlay).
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
