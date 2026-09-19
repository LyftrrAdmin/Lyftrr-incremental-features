# Send real skill proficiency to role resolution

**Status:** Design
**Date:** 2026-09-20
**Services:** `apps/backend` **and** `apps/AI` — must land in one release
**Related:** [Live acceptance](./trajectory-live-acceptance-2026-09-20.md)

---

## 1. The problem

`buildRoleResolutionInput` hardcodes an empty proficiency map:

```ts
// apps/backend/src/services/role-resolution.utils.ts:95
skillProficiency: {},
```

That value is both **hashed** into `role_resolution_input_hash` and **sent** to the AI:

```ts
// apps/backend/src/services/role-resolution.service.ts:113
skill_proficiency: input.skillProficiency,   // always {}
```

So the AI's role resolution never sees a user's assessed BARS values. `score_expectation_coverage`
compares a person's proficiency against each level's `min_proficiency`; with an empty map every
skill the person holds is scored at `UNSTATED_PROFICIENCY_DEFAULT` instead of what was measured.

The hardcode arrived in the feature's original commit (`34c22ca`, 27-Jun-2026) with no comment. It
reads as an oversight rather than a decision: `loadUserSkillProficiency(userId)` already exists
(`user-skills.service.ts:67`) and returns exactly the map this needs.

### 1.1 The most costly instance

The **baseline questionnaire** is where BARS proficiency is measured. On submit it calls
`resolveAndPersistProfileRoles` (`baseline-questionnaire.service.ts:307`, `baseline-router.ts:82`).

So the single flow that knows a user's assessed proficiency discards it before resolving their role.
Fixing the hardcode makes that re-resolution proficiency-aware on day one, with no new machinery.

### 1.2 It also breaks the resolution cache, silently

The trajectory path sends the **real** map (`trajectory.service.ts:206` calls
`loadUserSkillProficiency`; `:200` puts it on the snapshot) alongside the **stored** hash
(`:198`), which was computed from `{}`.

The AI recomputes the hash from the snapshot and compares. They diverge for any user with an
assessed skill, so `resolve_roles_for_cached_profile` returns `None` — **permanently**, for exactly
the users carrying the most data. A miss is silent and nothing counts it.

A fix shipped on 2026-09-20 (`7fd09fe`) made the AI hash `{}` to match Node, restoring cache hits.
That is a workaround for a divergence the backend causes, and this design replaces it.

---

## 2. Design

### 2.1 Send the real map, to both legs

`buildRoleResolutionInput` becomes async and loads the user's proficiency instead of hardcoding
`{}`. `userId` is already in scope at its only call site (`role-resolution.service.ts:272`, inside a
function that queries `profiles` by `user_id`).

The map goes to **both** the current and target legs. Scoping it to the current leg was considered
and rejected: the readiness leg's gap analysis needs proficiency on target-role skills, and
narrowing it would discard that signal. `resolve_profile_roles` already passes
`skill_proficiency` to both (`role_resolution.py:930`, `:939`).

**No de-duplication work is required.** A skill expected by both the current and target level is
asked once — `composePool` dedupes by key, and the questionnaire's own comment is explicit:
*"handing it the same set twice is a no-op rather than a doubling"*
(`baseline-questionnaire.service.ts:438`).

### 2.2 Revert the AI-side workaround, in the same release

`compute_profile_input_hash` (`apps/AI/app/services/taxonomy/profile_resolution_cache.py`) goes back
to hashing the supplied map rather than a hardcoded `{}`.

**Both changes must ship in the same release** — not the same instant. Either alone, left in place,
re-breaks the hash in the opposite direction: backend-only makes Node write proficiency-aware hashes
the AI does not reproduce; AI-only makes the AI expect a field Node does not send. What must not
happen is one merging without the other. The few minutes *within* a release where one service is
ahead of the other is harmless, for the reason in §2.3.

### 2.3 Rollout is safe in any order

`deploy-prod.yml` deploys all five services in one run (`lyftrr-api` at :118, `lyftrr-ai` at :124),
so there is a window of minutes where one is new and the other old. That window is harmless:

| population | today | during rollout | after |
|---|---|---|---|
| no rated skills | hits — an empty map hashes identically either way | hits | hits |
| has proficiency | **never hits** | still never hits | **hits** |

The only users whose hash disagrees mid-rollout are the ones already missing 100% of the time. No
transitional dual-hash mechanism is needed, and there is no invalidation storm: nothing that
currently hits stops hitting.

### 2.4 Measure divergence; do not act on it

When the trajectory path resolves fresh and the result differs from the stored
`resolved_current_level_id`, emit a structured event with both level ids.

This is the measurement that decides whether any backfill is ever warranted. We currently have **no
evidence** that proficiency changes a resolved level at all — `score_expectation_coverage` reads it
only to compare against `min_proficiency` on skills the person already holds, so the effect may be
small or nil. Backfilling before knowing that would be paying for a change we cannot show matters.

The same event is the hook for a future "your role may have progressed — recompute?" suggestion.
None of that UX is built here.

### 2.5 Cards keep using the stored level

**This is a behaviour change, not a restatement.** Today a cache miss resolves fresh and scores the
request against that fresh result. After this change, when a stored `resolved_current_level_id`
exists and a fresh resolution disagrees with it, **the stored level wins for card scoring**; the
fresh resolution is still computed, but only to feed §2.4's divergence event.

The stored value therefore stays the single source of truth for what a user sees, and nothing on
their profile changes without an explicit event — which is what makes a proficiency update safe to
invalidate the cache with.

The AI already never writes `resolved_current_level_id`; Node owns persistence. So the fresh
resolution overwrites nothing in either case. Where no stored level exists, the fresh resolution is
used as it is today.

---

## 3. Out of scope

**Progression-triggered recompute.** The only writers of `resolved_current_level_id` are onboarding
(`onboarding.service.ts:240`, `:317`) and the baseline questionnaire (`baseline-router.ts:82`,
`baseline-questionnaire.service.ts:307`). **No milestone-completion or progression path re-resolves
a role today.** Building one is a feature with its own product question — suggest to the user versus
apply automatically — and belongs in its own spec.

**Backfilling existing resolutions.** Deferred pending §2.4's measurement.

**The `role_levels` schema divergence.** `infra/sql/006` creates it with an FK and
`UNIQUE(track_id, ordinal)`; Drizzle's `0076` creates it with neither, and both use
`IF NOT EXISTS`, so whichever migrator runs first defines the table. Unrelated to this change,
recorded because it was found alongside it.

---

## 4. Acceptance

| # | Criterion |
|---|---|
| A1 | A profile with assessed skills produces the **same** `role_resolution_input_hash` in Node and in the AI |
| A2 | A profile with **no** assessed skills produces the same hash before and after this change — nothing that currently hits stops hitting |
| A3 | Submitting the baseline questionnaire resolves the role using the proficiency just measured, not an empty map |
| A4 | `resolve_roles_for_cached_profile` returns a hit for a user with assessed skills — the case that is permanently cold today |
| A5 | A divergence between a fresh and a stored resolution emits its event with both level ids |
| A6 | Cards are scored against the **stored** level when the two differ |
| A7 | Backend and AI test suites each stay at their pre-existing failure counts |

A1 and A4 are the criteria that justify the work. A2 is the regression guard: it is the population
this change must not disturb.

---

## 5. Risks

**A changed hash invalidates nothing that currently works** (§2.3), but it does mean a user who
re-rates a skill gets a fresh resolution on their next trajectory run rather than a cached one. That
is correct — a changed input should produce a re-evaluated answer — and §2.5 keeps it from altering
anything the user sees.

**The measurement may show proficiency changes nothing.** That is a legitimate outcome, not a
failure: it would mean the resolution is robust to proficiency, and the value of this change is then
confined to fixing the cache. Worth knowing either way, and cheaper to learn than to assume.

**`buildRoleResolutionInput` becomes async**, so its callers must be checked. It has one call site
today; a synchronous variant must not be left behind for a future caller to pick up by accident.
