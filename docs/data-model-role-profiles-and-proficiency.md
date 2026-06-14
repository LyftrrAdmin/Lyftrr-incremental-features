# Data model: Role profiles, skill mapping & user proficiency

**Status:** Design / analysis (no migrations, no code — design only)
**Last updated:** 2026-06-14
**Covers:** Gap 1 (rich role/trajectory promotion + skill-taxonomy mapping) + Gap 2 (user-side skill proficiency) from [proposal gap analysis](./proposal-gap-analysis.md)
**Builds on:** [Skills, roles & trajectories data model](./data-model-skills-roles-trajectories.md) · `infra/sql/006_taxonomy_and_trajectory_skill_links.sql` (dormant scaffolding) · [Lifter matching](./data-model-lifter-matching.md)

---

## Why this doc

The proposal's "Career Knowledge Base" is mostly already present — in the trajectory `document` JSONB, not in a queryable model. This design makes one thing true across the whole system:

> **Every skill — whether expected by a role, taught in a trajectory stage, or held by a user — is the same standardized `skills.key`, carried with a proficiency level on one shared scale.**

From that single principle, three things follow as **one core model** (nothing deferred):

1. **Skill-taxonomy mapping** — role/trajectory skill *strings* resolve to `skills.key`.
2. **Rich role profiles** — roles become queryable nodes carrying salary, company archetypes, education, AI-risk, and expected skills+proficiency (promoted out of `document` JSONB).
3. **User proficiency** — the user side is the mirror of (2): the skills they hold, at a proficiency, on the same scale. This *is* Gap 2.

Readiness (the locked loop in the gap analysis) is then a direct compare: **user-actual vs role-expected**, same skills, same scale.

---

## Starting point (audit)

| Thing | State today |
|---|---|
| `skills` catalog | Live: `key/label/category/aliases`. **No proficiency.** |
| Profile skills (`skills`, `current_skills`, `expertise_areas`) | Already **resolved to catalog keys** (validated, min 3 / max 15). **Proficiency-less `string[]`.** |
| Rich role data (salary tier-1/2, company types, education, AI-risk, role skills+proficiency) | Present **only inside `career_trajectories.document` JSONB** (`start_role`/`target_role`/`future_proofing`). Not queryable. |
| Taxonomy + skill-link scaffolding (`role_levels`, `role_level_skills`, `career_trajectory_skills`, level FKs, `resolved_*_level_id`, editorial queue) | **Defined in `006` but dormant** — untracked, unapplied, no backfill, no code references. |

So `006` already scaffolds the *mapping* half. This design (a) treats that scaffolding as core and populated, (b) **adds the rich role-field promotion `006` left in JSONB**, and (c) **adds user proficiency `006` explicitly skipped** (`profiles.skills` unchanged).

---

## The unified model

```
                       skills (taxonomy, the spine)
                              ▲           ▲
            expected (role)   │           │   held (user)
                              │           │
   role profile ── role_skills ─────── user_skills ── user
   (salary, edu,    (skill_key,         (skill_key,
    company, AI-risk, proficiency,       proficiency,
    + expected skills) importance)        source)
        ▲
        │ start/target reference
   trajectory ── stage skills (skill_key, proficiency target)
```

Two sides of one model: **role profiles declare expected skills+proficiency; users hold skills+proficiency; both speak `skills.key` on one scale.** Trajectories reference role profiles and teach mapped skills per stage.

### 1. Skill-taxonomy mapping (normalization everywhere)

Every skill reference resolves to `skills.key` through the **shared resolver** already used by profile validation and the resume parser (exact key → label → alias → global alias):

| Source of skill text | Where it lives today | Maps to |
|---|---|---|
| Role `key_skills[].skill` (e.g. "System Design (module-level)") | `document.start_role` / `target_role` | `skills.key` + proficiency |
| Stage `skills_to_acquire[].skill_name` | `document.stages[]` | `skills.key` + proficiency target |
| User profile skills | `profiles.skills[]` (keys, no proficiency) | `skills.key` + proficiency (new) |

- A normalized overlay holds the resolved links (the `career_trajectory_skills` shape in `006`: `context` ∈ start_role/target_role/stage, `skill_key`, `raw_skill_label`, `proficiency`, `importance`).
- Strings that don't resolve go to an **editorial queue** (`skill_label_unmapped`), never silently dropped — keeps the taxonomy as the single source of truth.
- The free-text `raw_skill_label` is retained alongside the key, so nothing is lost if a mapping is later corrected.

### 2. Rich role profiles (promotion — now core)

Roles become **first-class, queryable nodes** keyed by the taxonomy `level_id` (so a role's rich data lives once and is referenced by every trajectory that starts/ends there — no duplication across trajectory JSON). The trajectory's `start_role`/`target_role` reference a `level_id`; the canonical rich data lives on the role node.

**Role profile node — fields promoted out of `document`:**

| Field | Source in document | Notes |
|---|---|---|
| `salary_range` (tier-1 / tier-2: min / max / median, INR) | `*_role.salary_range_inr` | **City-tiered** — salary is a property of the role, not the path |
| `typical_company_types` | `*_role.typical_company_types` | Company archetypes |
| `typical_education`, `education_tier_relevance` | `*_role.typical_*` | — |
| `experience_years_range` | `*_role.experience_years_range` | min/max |
| `growth_outlook` | `target_role.growth_outlook` | — |
| `ai_automation_risk` | top-level `future_proofing` | AI-readiness signal per role/domain |
| **expected skills** | `*_role.key_skills[]` | → `role_level_skills` (`skill_key`, `proficiency`, `importance`) |

**Stays path-specific (on the trajectory/stage, not the role node):** `stages[].salary_at_stage_end_inr`, stage objectives, blockers, milestones, `india_context`, `roi_summary`. These are properties of *the journey*, not *the role*.

Net: **role profiles capture salary + the rich attributes + expected skills**; trajectories reference them and own only what is path-specific.

### 3. User skill proficiency (Gap 2 — the mirror)

The user side is the symmetric counterpart of role expected-skills: `user_skills` mirrors `role_level_skills`.

| Field | Purpose |
|---|---|
| `user_id` + `skill_key` | the held skill (taxonomy key) |
| `proficiency` | how strong, on the shared scale |
| `source` | how we know — `onboarding` / `baseline_questionnaire` / `resume` / `milestone` (later: `assessment`) |
| `assessed_at` | recency (proficiency can decay / be re-measured) |

- `profiles.skills` (the existing keys list) stays as a simple denormalized view of "skills I have"; `user_skills` is the **proficiency-bearing source of truth**.
- Seeded at first-time **baseline** (questionnaire self-report + resume parse). Later refined by milestone-time assessments (deferred). No assessments at baseline.

### 4. One proficiency scale

Unify on **0–3** (so the proposal's Skill Gap Check and the existing role enum reconcile without arithmetic gymnastics):

| 0 | 1 | 2 | 3 |
|---|---|---|---|
| none / absent | entry | intermediate | advanced |

Role expected-skill targets map to 1–3 (`entry`/`intermediate`/`advanced`); user-held proficiency is 0–3 (0 = doesn't have it). **Per-skill readiness gap = `max(0, target − actual)`.**

### 5. Derived readiness (the locked loop)

Readiness is computed, not stored as truth — recomputed whenever user proficiency changes:

```
user_skills (actual, 0–3)  ─┐
                            ├─ per-skill gap = max(0, target − actual)  ─► readiness
role_level_skills (target)  ─┘   (weighted by importance: core vs nice_to_have)
   for the resolved start + target role profiles
```

- **Current-role readiness:** gaps vs the **start** role profile's core skills.
- **Transition readiness:** gaps vs the **target** role profile's core skills.
- Drives adaptive-roadmap emphasis (front-load the biggest core gaps).
- Update trigger now = baseline questionnaire; later milestone completion (needs the milestone→outcome→skill link — Gap 4) and assessments (deferred). Skill-only for now.

---

## Approach (how it gets built / run)

Design-level pipeline (no code) for the four moving parts behind the model above.

### Promotion + skill-normalization backfill — one pass over the catalog

A **re-runnable, idempotent** job over `career_trajectories.document`:

1. **Promote role fields** — extract `start_role`/`target_role` salary / company / education / experience / AI-risk into role-profile nodes keyed by the resolved `level_id` (**deduped — one node per role level**, not per trajectory).
2. **Normalize skills** — for every `key_skills[].skill` and `stages[].skills_to_acquire[].skill_name`, run the **shared resolver** (exact key → label → alias → global alias) → write the normalized link (`context`, `skill_key`, `proficiency`, `raw_skill_label`). Unresolved strings → **editorial queue** (occurrence-counted), never dropped.
3. `document` JSONB stays the source of truth until backfilled; the job re-runs as the resolver/taxonomy improves.

### Role resolution (text → `level_id`)

Normalize the role string → exact `role_aliases` lookup → `level_id` (optional skill-overlap tie-break when ambiguous). Cache on `profiles.resolved_current_level_id` / `resolved_target_level_id`. Unresolved → skip level-aware features and fall back to hybrid search (graceful, per the skills-trajectories doc).

### `role_level_skills` seeding

Seed from the promoted role profiles' `key_skills` (`skill_key` + proficiency target), then editorial refinement. This is the **readiness target**.

### `user_skills` population

Written by the baseline questionnaire (Gap 3, `source='baseline_questionnaire'`) and resume parse; later by milestone rollup (`source='milestone'`). Source-tagged so readiness can weight measured > self-reported.

### Readiness recompute

Derived, **never stored as truth**. **Trigger:** any `user_skills` change (baseline complete; milestone per-skill rollup). **Compute:** per-skill gap `= max(0, target − actual)` vs the resolved start/target role profiles' `role_level_skills`, weighted by `importance` (core vs nice_to_have). **Cache** the computed readiness on the user trajectory (alongside existing derived caches); invalidate on `user_skills` change.

### Caching principle (cross-cutting)

Per-catalog-trajectory derivations — skill normalization (above), Gap-4 milestone/activity derivation, Gap-3 `(skill × domain)` anchors — are computed **once at ingest/backfill and version-invalidated**, never per request/user.

---

## Relationship to `006` and the skills-trajectories doc

| Element | `006` status | This design |
|---|---|---|
| `role_levels` / `role_aliases` / `role_level_skills` | scaffolded | **core + populated** (seed `role_level_skills` from role `key_skills`) |
| `career_trajectory_skills` + `skill_label_unmapped` | scaffolded | **core + backfilled** from `document` |
| `resolved_*_level_id` on profiles | scaffolded | **core** — set by role resolution |
| Rich role fields (salary/company/education/AI-risk) | **left in JSONB** | **promoted to role-profile nodes** |
| User proficiency | **explicitly skipped** (`profiles.skills` unchanged) | **added as `user_skills`** |

This design **supersedes the "deferred" calls** in `006`'s comments and in the gap analysis for these two items: rich promotion and user proficiency are now part of the core model.

---

## Open points

1. **Milestone → outcome → skill link (Gap 4)** — the readiness *update-on-completion* trigger depends on it; designed next, not here.
2. **Milestone granularity / retention** — carried open item: a trackable activity layer beneath milestones for weekly-cadence proficiency updates.
3. **`role_level_skills` seeding** — derive from role `key_skills` in the catalog, or curate per taxonomy level? (Likely: backfill from `key_skills`, then editorial refinement.)
4. **Salary freshness** — role-node salary needs a refresh cadence (proposal: 6 months); ownership/cadence TBD.
5. **Backfill + seeding execution** — the actual migration/backfill/seed jobs are implementation, deliberately out of scope of this analysis.

---

## Revision log

| Date | Change |
|------|--------|
| 2026-06-14 | Initial design: unified skill-proficiency model across role profiles ↔ trajectories ↔ users; rich role promotion (salary/company/education/AI-risk) and `user_skills` made core (not deferred); 0–3 scale; derived readiness compare; extends dormant `006` |
| 2026-06-14 | Added **Approach** section: promotion + skill-normalization backfill, role resolution, `role_level_skills` seeding, `user_skills` population, readiness recompute trigger/cache, cross-cutting caching principle |
