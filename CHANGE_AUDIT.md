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

### 2026-09-16 — repo tooling setup (not an apps/backend or apps/frontend change)

- Files: `.githooks/pre-commit` (new), `CHANGE_AUDIT.md` (new)
- Feature: none yet — this is the audit mechanism itself, set up ahead of
  the parallel-web-search + reflexion trajectory feature (apps/AI only)
  so any future exception is tracked from the start.
- Why: requested directly — a standing record of any change outside
  `apps/AI`, since the AI feature work is meant to be scoped to that folder.

### 2026-09-16 — auto-select guard for wrong-domain "best match" cards

- Files: `apps/backend/src/services/trajectory-job-processor.ts`,
  `apps/backend/src/workers/trajectory.queue.ts`
- Feature: supports the target-domain correctness work being done in
  `apps/AI` this session (reflexion agent, domain-group filtering) — the
  reflexion rules are meaningless if the backend can still silently auto-build
  a roadmap from an off-target "best match" card before a human ever sees it.
- Why: `autoSelectBestPath` (used when a goal is adopted straight from a
  Reality Check's "Nearer Goal, Faster" suggestion) trusted whichever
  path option was flagged `isBestMatch`, even when that card was a same-domain
  catalog neighbor rather than the actual AI-generated card for the adopted
  target. Confirmed live: a CFO target's "Nearer Goal, Faster" flow
  auto-built an unrelated "Data Scientist" roadmap. Fixed by adding a
  `bestIsAiRequested = pathPayloads[bestIdx]?.source === 'ai'` guard so
  auto-select only ever fires on the AI-generated card for the adopted
  target, never a catalog fallback; `trajectory.queue.ts` carries the
  `autoSelectBestPath` field this guard depends on. Verified against the
  CFO reproduction case.
- Status: **kept** — verified, directly required by tonight's work.
  (These two files were written to disk when this fix was made but not
  committed with the rest of that session's work until now — this note's
  own diff is what carries them into a commit alongside this file, per the
  pre-commit hook's requirement.)

### 2026-09-16 — reverted, not required for current work

- Files reverted to their committed state (discarded working-tree changes):
  `apps/backend/src/services/trajectory.service.ts`,
  `apps/frontend/src/app/trajectory/(flow)/summary/page.tsx`,
  `apps/frontend/src/app/trajectory/matches/page.tsx`
- Why: these had uncommitted edits from earlier in this session but aren't
  needed for the reflexion/web-search feature or the auto-select fix above,
  and were discarded before merging in 8 incoming upstream commits to avoid
  unnecessary conflict surface outside the AI-only editing scope. If the
  frontend summary-page styling fix or the matches-page change are still
  wanted, they'll need to be redone deliberately as their own tracked change.

### 2026-09-16 — wire up autoSelectBestPath for the "Nearer Goal, Faster" flow

- Files: `apps/backend/src/services/trajectory.service.ts`
- Feature: closes the Reality-Check loop bug reported live (software developer
  engineer → IT Project Manager: choosing "Nearer Goal, Faster" → "Associate
  Project Manager" re-triggered another Reality Check instead of building the
  trajectory, repeatedly).
- Why: `trajectory-job-processor.ts` already had a full pre-acknowledge +
  auto-build mechanism gated on `TrajectoryJobPayload.autoSelectBestPath`
  (built for the earlier CFO/wrong-domain auto-select-guard fix, see above)
  -- but `enqueueGenerationJob()` never accepted or forwarded that flag, and
  `regeneratePathsForRealityCheckResolution()` (the function that runs
  specifically when a user adopts a "Nearer Goal, Faster" suggestion) never
  passed it. So every nearer-goal adoption ran as a plain `generate_paths`
  job, which lets the AI service's reflexion/aspiration-realism check
  re-evaluate the just-adopted goal from scratch and potentially flag it
  again -- an already-vetted target looping back into another Reality Check.
  Fixed by adding an `autoSelectBestPath` parameter to `enqueueGenerationJob()`
  and passing `true` from `regeneratePathsForRealityCheckResolution()` only
  (not from `postGenerate` or `regenerateTrajectoryForNewGoal`/"Change Career
  Goal", which still need their own first Reality Check). Per the explicit
  request: reflexion's Reality Check now only ever runs on the first
  generation for a target; adopting "Nearer Goal, Faster" goes straight into
  building that trajectory.
- Status: **kept** — this is the direct fix for the reported loop.

### 2026-09-16 — drop the false-precision duration claim on the nearest-goal suggestion

- Files: `apps/frontend/src/components/trajectory/RealityCheckModal.tsx`
- Feature: supports the `apps/AI` reflexion/aspiration-realism work this
  session — the "Realistic Nearest Step" / "Nearer Goal, Faster" suggestion
  is computed with a generic ordinal-gap heuristic
  (`gap * _MONTHS_PER_LEVEL_ESTIMATE` in `aspiration_realism.py`) that has no
  idea some steps require years of schooling/licensing rather than an
  ordinary promotion. Confirmed live: "fashion designer → neuro surgeon"
  produced "Intern in General Surgery, achievable in 1 year" — a specific,
  confident duration claim that is actively wrong for that step.
- Why: rather than trying to make the heuristic domain-aware (a much bigger
  change), the fix is to stop asserting a specific duration for the nearest
  goal in the UI at all, per direct request ("while suggesting the nearest
  goal dont give the time for it"). `apps/AI`'s `aspiration_realism.py` and
  `trajectory_reflexion.py` (web-search fallback) now use a caption with no
  duration ("a more attainable next step from your current level") instead
  of "achievable in {timeline} from your current level"; this frontend file
  is the other half — the "Nearer Goal, Faster" option card's subtitle
  dropped `in ${nearestSuggestion.timelineLabel}` from its text so it no
  longer states a time either. `timelineLabel` is left on the underlying
  suggestion object/schema untouched (it's still used internally when the
  suggestion is adopted, in `resolveRealityCheck`'s `patchUserProfile` call)
  — only the user-facing copy changed.
- Status: **kept** — this is the direct fix for the reported issue.

### 2026-09-16 — export formatPathOptionId (CI build break)

- Files: `apps/backend/src/services/trajectory.service.ts`
- Feature: none — this is a plain compile fix, not a feature change.
- Why: CI's `nx run-many -t build` failed on `backend:build` with
  `TS2459: Module "./trajectory.service" declares 'formatPathOptionId'
  locally, but it is not exported`. `trajectory-job-processor.ts` imports
  `formatPathOptionId` alongside six other named imports from
  `trajectory.service.ts`; every other import in that same block (
  `buildPathOptionsForSse`, `captureTrajectorySnapshotV1`,
  `getRefinementStatusDto`, `loadProfileSnapshot`, `selectPath`,
  `upsertRealityCheck`, `TrajectoryPathOptionInsertFields`) was already
  correctly exported — only `formatPathOptionId` was declared as a plain,
  non-exported `function`. Added the missing `export` keyword; no other
  change. No duplicate export existed for this name, and no other import in
  the same block was affected.
- Status: **kept** — direct fix for the CI build failure.

### 2026-09-17 — preserve long-term aspiration when adopting "Nearer Goal, Faster"

- Files: `apps/backend/src/services/trajectory.service.ts`
- Feature: supports the `apps/AI` reflexion domain-relatedness work this
  session (`trajectory_reflexion.py`'s `enforce_similar_options_related_to_target`
  / `enforce_single_target_domain_nearest_goal`, both now judged by an LLM
  rather than a hardcoded keyword list) -- that judge is only as good as the
  context it's given, and this was a gap in what the backend hands it.
- Why: confirmed live -- "SDE -> Marine Biologist", downgraded via "Nearer
  Goal, Faster" to "Research Assistant", still showed an "SDE to Machine
  Learning Engineer" catalog card as a "similar path". `resolveRealityCheck`'s
  `nearer_goal` branch overwrote `target_role` with the adopted suggestion
  but never recorded what it was adopted FROM, so by the time the AI
  service's reflexion domain judge ran, all it had was the bare string
  "Research Assistant" -- genuinely ambiguous on its own (a CS/ML research
  assistant is just as plausible a reading), so it reasonably let the ML
  Engineer card through. Fixed by backfilling `career_ambition` with the
  pre-patch `target_role` (the original long-term aspiration) whenever the
  Riser hasn't already set their own career goal in Settings, so it's never
  overwriting an explicit value. `apps/AI`'s domain-judge prompts
  (`_llm_domain_match`, `_llm_batch_domain_match` in `trajectory_reflexion.py`)
  were updated in the same pass to actually read `profile.career_ambition`
  as "the longer-term aspiration this target role was adopted toward" when
  judging a candidate's relatedness.
- Status: **kept** — direct fix for the reported issue.

### 2026-09-17 — stop auto-committing a path on "Nearer Goal, Faster"; require explicit Proceed

- Files: `apps/backend/src/services/trajectory-job-processor.ts`,
  `apps/backend/src/services/trajectory.service.ts`
- Feature: reverses part of the "wire up autoSelectBestPath for the Nearer
  Goal, Faster flow" fix logged above in this file (2026-09-16), which this
  session's own testing showed to be its own bug.
- Why: confirmed live -- adopting "Nearer Goal, Faster" for "Financial
  Analyst -> CFO" (suggested nearer goal "FP&A Manager") landed the Riser
  directly on the Rise dashboard with "FP&A Manager" already marked as their
  committed trajectory, with no "Proceed" ever clicked. Root cause: the
  generation triggered by adopting a nearer goal still computed and
  published ALL path option cards on the wire (as if presenting a real
  choice), but `autoSelectBestPath` then called `selectPath()` on the best
  one immediately afterward in the same job -- before the Riser could ever
  see or act on the cards, the existing "already committed" redirect guards
  on `/trajectory/matches` and `/trajectory/detail` (DRIFT-072/D199) would
  fire on next load and bounce them straight past the picker. The multi-card
  picker was never functionally real in this flow. Fixed by removing the
  `selectPath()` call entirely -- `trajectory-job-processor.ts`'s local flag
  is renamed `nearerGoalAlreadyVetted` to reflect what it still legitimately
  does (suppress the redundant Reality Check this generation would otherwise
  trigger for a target that was already vetted one Reality Check ago, which
  is what the original "wire up autoSelectBestPath" fix was actually for and
  the real fix for the reported infinite-loop bug). The `autoSelectBestPath`
  name is kept on the queue payload type / `trajectory.service.ts` parameter
  to avoid churn, with comments updated to say plainly it no longer
  auto-selects. Net effect: adopting a nearer goal still skips a second
  Reality Check (no loop), but the Riser now always sees the real path
  picker and must explicitly proceed, same as any other generation.
- Status: **kept** — direct fix for the reported issue, per explicit request
  to require an explicit Proceed step.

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
