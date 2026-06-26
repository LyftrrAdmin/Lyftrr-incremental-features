# Proposal gap analysis: trajectory intelligence (skills + adaptive questionnaire)

**Status:** Analysis / scoping (pre-design)
**Last updated:** 2026-06-13
**Source proposal:** `docs/KB_Unified_Strategy_Proposal (2).html` (client, 2026-06-05)
**Related:** [Skills, roles & trajectories data model](./data-model-skills-roles-trajectories.md), [Architecture improvements](./improvements.md), [Lifter matching](./data-model-lifter-matching.md)

---

## Why this doc

The client proposal ("Unified KB & User Intelligence Strategy") describes four systems: a 3-layer Career Knowledge Base, User Intelligence (progressive questionnaires + assessments), a Retrieval Engine, and a Growth Flywheel. Much of it overlaps work already designed in `improvements.md` and the skills-trajectory doc, and much of the KB is **already present in the trajectory document model** (`apps/AI/sample_trajectories.json`).

This doc maps the **actual delta** — what genuinely needs building to improve trajectory matching with skills + an adaptive questionnaire — and records the **scope we've agreed to pursue first**: *first-time skill baselining + an adaptive roadmap.* Milestone-time assessments, switch-retrieval depth, and the growth flywheel are explicitly deferred.

---

## Verdict in one line

The proposal's "3-layer KB" is **mostly subsumed by the existing trajectory document** — salary lives on the role, L2 ≈ the trajectory, L3 ≈ the trajectory summary. The real work is **(a) promoting that rich document into queryable base models + normalizing skills**, plus **(b) the user-intelligence slice** (baseline questionnaire + user-side skill proficiency) and **(c) a milestone→outcome→skill link** that powers a derived readiness loop.

---

## What's already covered (no new systems)

The trajectory `document` (see `sample_trajectories.json`, persisted in `career_trajectories.document` JSONB) already carries nearly everything the proposal frames as "new layers":

| Proposal element | Already in the trajectory document |
|---|---|
| L1 salary (tier-1/tier-2, min/max/median) | `start_role.salary_range_inr.{tier_1,tier_2}` |
| L1 company archetypes | `typical_company_types` |
| L1 education | `typical_education`, `education_tier_relevance` |
| L1 skills **with proficiency** (role-side) | `key_skills[].proficiency_level` (e.g. "System Design" → intermediate) |
| L2 India blockers | stage `blockers[]` (`why_it_happens`, `severity`, `how_to_overcome`) + top-level `india_context` |
| L2 stage mechanics | `stages[].{objective, skills_to_acquire, mentor_profile, salary_at_stage_end_inr, risk_indicators}` |
| L3 summary fields | `roi_summary`, `difficulty`, `total_duration_months_*` |
| AI Readiness Module | top-level `future_proofing` |
| Movement / vertical-vs-switch routing | movement classification (vertical/horizontal/lateral) in skills-trajectory doc |
| Hybrid retrieval (embedding search) | lexical + dense (pgvector) already in the AI service |
| LLM fallback + confidence + editorial queue | `is_generated` flag + "no auto-merge" editorial queue in `improvements.md` |

**Conclusion:** System 1 needs **no new entities**. Salary belongs to the role; L2 is the trajectory; L3 is its summary. The proposal's only genuinely *structural* KB ask — decoupling L2 into *reusable* transition edges for switch-composition + 4-step switch retrieval + bridge paths — is an **optimization, deferred** (see Out of scope).

### Terminology fix: where skill proficiency actually lives

- The `skills` **catalog** table (`skills.ts`) has **no** proficiency — it is `key/label/category/aliases`.
- `role_level_skills` is a **proposed, unbuilt** join table in the skills-trajectory doc — `(level_id, skill_key, proficiency, importance)` — for attaching expected skills to a taxonomy level. It is *not* the catalog.
- **Role-side** skill proficiency already exists, as free text, in `document.*_role.key_skills[].proficiency_level`.
- **User-side** skill proficiency does **not** exist — `profiles.skills` is a bare `string[]`. This is the gap.

---

## The real gaps (scoped delta)

### Gap 1 — System-1 model promotion

The persisted/normalized tables are far thinner than the `document` JSONB. `trajectory_stages` / `trajectory_milestones` / `trajectory_skills` drop salary, blockers, `evidence`, `future_proofing`, etc., and skills are stored as free text.

**Work:** promote the rich document fields into the queryable base model (roles carry salary/education/company/AI-risk; stages carry blockers; etc.) and **normalize skill strings to `skills.key`** (the same normalization the matching engine and readiness loop both need).

> ⚠️ Open verification: audit the **document → DB persistence mapping** in code (`bff_trajectory_catalog.py`, `trajectory_persist.py`, the `trajectory-*` schema) to quantify how much of the document is actually persisted today vs. only living in JSONB. This sizes Gap 1.

### Gap 2 — User-side skill proficiency

Capture the user's actual proficiency **per `skills.key` (0–3)**, replacing/augmenting the bare `profiles.skills` list. Seeded by the baseline questionnaire (Gap 3); later refined by milestone-time assessments (deferred).

### Gap 3 — Adaptive baseline questionnaire (the flow)

A **progressive, structured-output, bank-driven** questionnaire for first-time baselining. Principles from the proposal that apply now:
- **Progressive** — only stage-relevant questions, not 40 upfront.
- **Adaptive** — select/rephrase from a curator-approved bank based on prior answers; no free-form LLM invention.
- **Structured output** — every answer maps to a typed profile field (proficiency, intent, constraints); no free text in the retrieval index.

**Scope now:** baseline only — **no scored assessments at baseline.** Output seeds Gap 2 (skill proficiency) + intent fields used by routing and roadmap personalization.

### Gap 4 — Milestone → structured outcome + milestone↔skill link

Today a milestone is `{ milestone, evidence, typical_timeline_months }` in the document; the persisted row has `career_value_inr`, `recommended_actions`, `rationale`, `status`, `completion_percent` — **no structured outcome and no skill link** (skills sit at the *stage* level via `skills_to_acquire`, not the milestone).

**Work:** give each milestone a **first-class structured outcome** — skill(s) acquired (normalized `skill_key` + target proficiency), and/or measurable result, and/or role/salary delta — either sourced from richer reference data or **derived**. This is the link the adaptive roadmap targets and the readiness loop consumes.

### Gap 5 — Derived readiness loop (LOCKED definition)

Readiness is a **derived, skill-based value, recomputed whenever the underlying skill proficiency changes.**

```
baseline questionnaire ─► user skill proficiency (per skills.key, 0–3)
       │
       ▼
compute gap vs role expected key_skills/proficiency ─► readiness
       │
       ▼
adaptive roadmap (emphasize/prioritize milestones closing the gap)
       │
       ▼
milestone achieved ─► milestone OUTCOME (skill delta)  ─┐
       │                                                 │
       └──────────────── updates user skill proficiency ◄┘ ─► readiness recomputes
```

**Locked phasing:**
- Update trigger now = **milestone completion** (`status → done` ⇒ infer linked skill gained). Milestone-time **assessment** later *refines* this with a measured score (deferred).
- Readiness is **skill-only** now. The proposal's multi-factor "Readiness Scan" (motivation, financial runway, timeline realism) is a deferred assessment.
- Hard dependency: Gap 5 only works if Gap 4 exists — milestone achievement must map to a concrete skill-proficiency delta. **They lock together.**

---

## In scope vs deferred

**In scope (this effort):** first-time skill **baseline** (Gaps 2 + 3) → **adaptive roadmap** (Gap 5 readiness driving milestone emphasis) on a **promoted, normalized model** (Gap 1) with **milestone outcomes** (Gap 4).

**Deferred (not now):**
- Milestone-time **scored assessments** (Readiness Scan, Skill Gap Check, Switch Feasibility, Milestone Check-in) + their generation pipeline.
- Multi-factor readiness (beyond skills).
- Reusable **L2 transition-edge templates**, 4-step **domain-switch retrieval**, **bridge paths**.
- **Growth flywheel** — outcome calibration, candidate-table promotion thresholds, assessment-pattern mining.
- **Region** signal.

---

## Open points

1. **Milestone granularity / retention** — milestones today are high-level and 3+ months long; that gives almost no retention hooks *and* a coarse, infrequent readiness signal (the two are linked). Likely future shape: a **granular, trackable activity layer beneath milestones** (day–week cadence, each optionally tied to a sub-skill) so progress and the readiness update happen weekly, not quarterly — and the eventual flywheel gets denser outcome data. *Carried as an open design item; not in this pass.*
2. **Outcome source** — per Gap 4, decide per field whether the milestone outcome is **authored in reference data** or **derived** (from `evidence` text + `skills_to_acquire` + stage salary). Likely hybrid.
3. **Document→DB mapping audit** (Gap 1) — needed to size the promotion work before design.

---

## Revision log

| Date | Change |
|------|--------|
| 2026-06-13 | Initial gap analysis vs client proposal; System-1 subsumed in trajectory document (promotion, not new layers); scoped to baseline + adaptive roadmap; locked derived readiness loop; milestone→outcome→skill link; deferred assessments/switch-retrieval/flywheel/region; open point on milestone granularity |
