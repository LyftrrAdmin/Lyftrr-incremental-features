# Design: Milestone outcomes + trackable activities (Gap 4)

**Status:** Design / analysis (no code, no migrations — design only)
**Last updated:** 2026-06-14
**Covers:** Gap 4 (milestone → outcome → skill) **+** the milestone-granularity / retention open point, folded in
**Feeds / builds on:** [Role profiles, skill mapping & proficiency](./data-model-role-profiles-and-proficiency.md) (readiness loop, `user_skills`) · [Adaptive baseline questionnaire](./adaptive-baseline-questionnaire.md) (same grounded-LLM + cache pattern) · [Skills, roles & trajectories](./data-model-skills-roles-trajectories.md)

---

## Why this doc

This closes the **update half of the readiness loop**: *activity done → skill proficiency delta → readiness recomputes* — and it fixes the **retention** problem in the same stroke. Milestones today are high-level and 3+ months long; that gives almost no progress hooks and a coarse, infrequent readiness signal. Breaking milestones into **trackable activities** gives weekly-cadence progress *and* a denser proficiency signal.

Design only — no code, no migrations.

---

## Current state

- Skills live at the **stage** level: `stages[].skills_to_acquire[]` (each with `proficiency_target`).
- A milestone is `{ milestone, evidence, typical_timeline_months }` in the document; the persisted `trajectory_milestones` row adds `recommended_actions` (a `string[]`), `rationale`, `career_value_inr`, `status`, `completion_percent`.
- **Milestones don't reference skills, have no structured outcome, and `recommended_actions` is unstructured and untracked.** That latent action list is what we formalize.

---

## The two-level outcome model

```
milestone ── outcome: skill set        ← LLM-derived from the stage's skills_to_acquire  ("milestone → multiple skills")
   └── activities[]                     ← formalized from recommended_actions; the trackable breakdown
         • skill_key          one primary skill (tagged from the milestone's skill set)
         • action             concrete step
         • status             not_started / in_progress / done   (days–weeks cadence)
```

- **Milestone → multiple skills** = the union of its activities' `skill_key`s (the outcome set).
- **Activities are the trackable unit** — each tied to one skill + a concrete action, with its own status. This is the retention layer (visible weekly progress) *and* the granular readiness signal.

---

## Derivation (grounded LLM, cached once per catalog trajectory)

Same grounding discipline as the rest of the system — structured in, structured out, no factual invention:

| Step | Input (grounding) | Output (structured) |
|---|---|---|
| Milestone → skill set | milestone text + the stage's `skills_to_acquire` (normalized to `skills.key`) as the candidate pool + taxonomy | set of `skill_key` + `proficiency_target` per milestone |
| Activity skill-tagging | each `recommended_actions` string + **the milestone's skill set** as the candidate pool | one primary `skill_key` per activity |

- Activities are **seeded by formalizing `recommended_actions`** (not generated from scratch); new activities can be added during personalization.
- Each activity tags to **one** primary skill (clean rollup); a milestone aggregates multiple skills via its activities.

### Caching (same principle as the Gap-3 anchors)

Derivation is **computed once per catalog trajectory and persisted**, then reused for every user who selects that path — *not* re-derived per user.

- **Where it's cached:** the **catalog side** — enrich `career_trajectories.document` (milestones gain a structured `activities[]` with `skill_key` + `proficiency_target`, and a milestone `skill_set`), optionally mirrored into the `career_trajectory_skills` overlay (extend its `context` to include `milestone` / `activity`) for queryability. **No new catalog system.**
- **When:** at catalog ingest / backfill (the same job that normalizes skills for Gap 1).
- **Invalidation:** re-derive when the trajectory document or the skill taxonomy changes (version stamp), exactly like the anchor cache.

---

## Schema placement (same family + one new table)

**One new per-user table — `trajectory_activities`** — because activities carry per-user **status** (can't be a JSON column if completion is tracked). It mirrors the existing `trajectory_stages` / `trajectory_milestones` / `trajectory_skills` shape (denormalized `trajectory_id` FK, status enum):

| Field | Purpose |
|---|---|
| `id` | PK |
| `milestone_id` (FK) | parent milestone |
| `trajectory_id` (FK, denorm) | fast single-table queries (same pattern as milestones/skills) |
| `skill_key` (FK → `skills.key`) | the one primary skill this activity builds |
| `action` | concrete step (from `recommended_actions`) |
| `activity_order` | ordering within the milestone |
| `status` | `not_started` / `in_progress` / `done` (subset of the existing milestone status vocabulary) |
| `created_at` / `updated_at` | — |

- **Milestone↔skill** (the outcome set) is the catalog-cached derivation; per-user it's the distinct `skill_key`s across that milestone's `trajectory_activities` (plus, optionally, `trajectory_skills.skill_key` which `006` already adds).
- **Copy-on-select:** when a user picks a path, the cached catalog activities are **copied into `trajectory_activities`** with `status='not_started'` — exactly how `document.stages[]` are already copied into the per-user stage/milestone tables today.

So: **one new per-user table in the existing trajectory schema family; the cached derivation rides in the existing catalog.** No separate subsystem.

---

## Readiness update — per-skill rollup (P2)

```
activity status → done                       # visible, fine-grained progress (retention)
   └─ when ALL activities for skill X under a milestone are done:
         user_skills(X).proficiency = max(current, target)   # commit on the 0–3 scale
         → recompute readiness (vs role_level_skills)         # denser than per-milestone
```

- Activities give the **visible weekly progress** regardless of proficiency commits.
- Proficiency commits at **per-skill rollup** — denser than per-milestone (different skills within one milestone finish at different times) while keeping the clean discrete 0–3 scale (no fractional proficiency).
- Source on the user's skill becomes `source='milestone'` (vs `baseline_questionnaire`), so readiness can weight a milestone-earned proficiency above a self-reported one.

---

## End-to-end flow

```
catalog ingest/backfill ─► derive milestone skill_set + activities (skill-tagged) ─► cache in catalog document/overlay
        │
user selects path ─► copy cached activities → trajectory_activities (status=not_started)
        │
user completes activities ─► per-skill rollup ─► user_skills proficiency ↑ ─► readiness recompute ─► adaptive roadmap re-emphasis
```

---

## Open points / decisions

1. **Self-marked completion (trust).** Activities are user-marked `done` (same trust model as milestone completion today). A later milestone-time **assessment** can validate before committing proficiency — deferred.
2. **Activity dependencies / ordering** — `activity_order` gives sequence; hard prerequisites between activities are out of scope for v1.
3. **Fractional progress (P1)** — if we later want sub-level progress (a continuous bar toward the next 0–3 level), it layers on without changing the table; deferred.
4. **Proficiency only moves up here** — decay/refresh is a separate concern (reputation/readiness recency), not this loop.
5. **Re-derivation cost** — caching keeps it one-shot per trajectory; budget the LLM derivation into the Gap-1 backfill job.

---

## Revision log

| Date | Change |
|------|--------|
| 2026-06-14 | Initial design: two-level milestone outcome (skill set) + trackable activities (formalized from `recommended_actions`, skill-tagged); grounded-LLM derivation cached once per catalog trajectory; new per-user `trajectory_activities` table in the existing schema family; readiness via per-skill rollup (P2); folds in the milestone-granularity/retention open point |
