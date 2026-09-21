# Backend / Frontend Change Audit

This project's AI-agent editing scope is `apps/AI` only. Any commit that
touches `apps/backend` or `apps/frontend` is blocked by the
`.githooks/pre-commit` hook unless this file is updated in the same commit
explaining why.

**One-time setup** (run once per clone):

```
git config core.hooksPath .githooks
```

Each entry below: date, files touched, the AI-folder feature that required
the change, and a one-line justification.

---

### 2026-09-17 — show "N/A" instead of a blank Realistic Nearest Step when no nearer goal survives

- Files: `apps/frontend/src/lib/reality-check-targets.ts`
- Feature: supports `apps/AI`'s reflexion agent
  (`trajectory_reflexion.py`'s `apply_reflexion`), which now guarantees
  `realityCheck.realisticNearestStep` is never blank -- it falls back to the
  literal string `"N/A"` when nothing survives the compound/malformed/
  wrong-domain checks in `enforce_single_target_domain_nearest_goal` nor the
  3 web-search retries in `fill_nearer_goal_via_web_search_if_missing`
  (`_NEARER_GOAL_WEB_SEARCH_MAX_ATTEMPTS`).
- Why: requested directly by the team (manager ask, relayed by the Riser) --
  the "Realistic Nearest Step" stat card on the Reality Check modal was
  rendering blank in this case (confirmed live on a "QA -> CTO in 3 years"
  aspiration). Fixed on the `apps/AI` side by having `apply_reflexion` set
  `"N/A"` as a final, un-overwritable fallback. That alone would have been a
  regression on this file: `nearerGoalSuggestion()`'s synthetic-suggestion
  fallback would have treated the literal string `"N/A"` as a real role
  title and reconstructed a suggestion object, incorrectly re-enabling the
  "Nearer Goal, Faster" option (`disabled={!nearestSuggestion}` in
  `RealityCheckModal.tsx`) right after the backend had just determined there
  was nothing to suggest. Added `'n/a'` to the existing `PLACEHOLDER_NEAREST`
  set so it's recognized as "no suggestion" the same way the pre-existing
  `'your next role'` / `'a nearer role on this track'` placeholders are.
- Status: **kept** — direct fix for the reported issue.

### 2026-09-17 — /trajectory/generating hands off to /trajectory/matches instead of skipping the Reality Check

- Files: `apps/frontend/src/app/trajectory/(flow)/generating/page.tsx`
- Feature: none in `apps/AI` -- this is a frontend routing bug that made the
  `apps/AI` reflexion/Reality Check work (this session, and the earlier
  Reality Check feature itself) invisible on one of its two entry points.
- Why: confirmed live -- (1) generate a trajectory for an ambitious target,
  see the Reality Check modal, click Cancel (client-only dismissal, no path
  selected); (2) go to the dashboard (`/rise`), which shows "Continue setup"
  (rendered whenever `error === 'no_trajectory'`, i.e. no path has been
  selected yet) linking to `/trajectory/generating`; (3) click it -- the
  trajectory cards for the original target role appear with NO Reality
  Check, and no LLM call is made. Root cause: `/trajectory/generating` is a
  second, older implementation of the same "generate + show paths" flow,
  written before the Reality Check feature existed and never updated when it
  was added only to `/trajectory/matches` (via
  `useTrajectoryPathGeneration`/`RealityCheckModal`). Its own `handleData`
  for the `paths_ready` SSE message read only `msg['paths']` and silently
  dropped `msg['realityCheck']`, then rendered its own path-selection cards
  directly (`setPhase('paths')`) instead of ever involving the modal. The
  "no LLM call" part of the report is real and expected, not itself a bug:
  `POST /api/trajectory/generate` (`postGenerate` in
  `apps/backend/src/services/trajectory.service.ts`) is intentionally
  idempotent -- since the earlier generation already finished
  (`user_trajectories.status = 'ready'`) and no path was ever selected, it
  just re-publishes the existing paths + realityCheck row over SSE rather
  than regenerating. The bug is that this page then discarded the
  realityCheck half of that exact same replayed event. `change-career-goal`
  routes here too (`router.push('/trajectory/generating')`) and its own
  docstring already assumed this page "hands off to the exact same
  /trajectory/generating -> /trajectory/matches -> baseline-assessment flow"
  -- that assumption was simply wrong for this page as it stood, so both
  entry points (dashboard "Continue setup" and "Change Career Goal") were
  silently skipping the Reality Check for any trajectory that reached this
  page after its first generation. Fixed by making this page's `showPaths`
  (fired for both the SSE `paths_ready` message and the poll backstop)
  redirect to `/trajectory/matches` instead of rendering its own cards --
  that page re-runs the same idempotent, no-LLM generate call and is the one
  place that actually implements the Reality Check gate
  (`requiresRealityCheck` + `RealityCheckModal`). The now-unreachable
  `'paths'`/`'selecting'` phase UI and `handleSelectPath` are left in place
  (dead code) rather than removed, to keep this a minimal, low-risk diff.
- Status: **kept** — direct fix for the reported issue.

### 2026-09-18 — backend's duplicate "N/A" placeholder guard was missing "n/a"

- Files: `apps/backend/src/services/reality-check-targets.ts`
- Feature: supports the same-role / no-grounded-stepping-stone reality-check
  work done in `apps/AI` this session (`aspiration_realism.py` now returns
  `realisticNearestStep: "N/A"` when no genuine nearer-term step exists).
- Why: `apps/frontend/src/lib/reality-check-targets.ts` already treats the
  literal string `"N/A"` as "no suggestion" (fixed 2026-09-17, entry above).
  This file is a SEPARATE, parallel copy of the same `nearerGoalSuggestion`
  logic that runs server-side first: `withHydratedNearerGoal` (called from
  `trajectory.service.ts`) hydrates `suggestedNearTermTargets` from
  `realisticNearestStep` *before* the payload ever reaches the frontend. Its
  `PLACEHOLDER_NEAREST` set never got the `"n/a"` entry, so it built a real
  suggestion object `{ title: "N/A", ... }` and shipped it down with a
  non-empty `suggestedNearTermTargets`. The frontend's own (already-correct)
  `nearerGoalSuggestion()` checks `suggestedNearTermTargets[0]` FIRST and
  returns it immediately if present -- so it never even reached its own
  `"n/a"` guard. Net effect: "Nearer Goal, Faster" stayed enabled with
  "Target N/A; revisit the longer goal later" instead of graying out.
  Confirmed live on "data scientist -> ai engineer in 6 months" (target role
  unresolved in the taxonomy). Fixed by adding `"n/a"` to this file's
  `PLACEHOLDER_NEAREST` set too, matching the frontend copy.
- Status: **kept** — direct fix for the reported issue.

<!-- New entries go above this line -->
