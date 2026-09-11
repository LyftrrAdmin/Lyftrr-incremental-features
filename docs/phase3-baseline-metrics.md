# Phase 3 pre-launch baseline — baseline questionnaire

**Purpose.** Gate G4 ("full rollout") compares the questionnaire completion rate after the
target-role readiness feature is enabled against the rate *before* it. Enabling on dev with real
users starts moving that number, so the pre-change value has to be captured first and it is not
recoverable afterwards. This file is that capture.

| Field | Value |
|---|---|
| Plan task | T1 (`.claude/plans/questionnair_error/phase3/01.plan.md`) |
| Gates | G4 — full rollout; guardrail A17 (completion rate within 5 pp over 7 days at canary share) |
| Window | **UNMEASURED — see "Status" below** |
| Captured by | — |
| Captured on | — |

## Status: NOT YET MEASURED

> **This file is a runnable template, not a measurement.** The numbers below are deliberately left
> blank. They could not be captured from the workstation where the plan was executed: the dev
> database is IP-blocked from it, and there is no analytics/log-aggregation access from there
> either. **Nothing here may be filled in with an estimate.** A wrong baseline is worse than a
> missing one — it would let G4 pass on a comparison against a number nobody measured.
>
> Whoever has dev/production database and log access should run the queries below, paste the
> results, fill in the window and the two identity fields above, and delete this block.
>
> **G4 stays ungated until then.** Do not enable `TARGET_ROLE_READINESS_ENABLED` for real traffic
> against an unfilled baseline.

Aggregates only. No user ids, no email addresses, no role titles in this document — it is a shared
artefact.

## 1. Metrics to capture

Use a **14-day window** ending immediately before `role_synthesis_target_enabled` is first turned on
(rollout step 4). Record the exact window; a short window is usable, an undated number is not.

| # | Metric | Value | Source |
|---|---|---|---|
| M1 | Questionnaire completion rate — sessions reaching `complete` ÷ sessions that got ≥ 1 question | | logs (§3) |
| M2 | `unavailable` rate — `/api/baseline/next` calls returning `unavailable` ÷ all calls | | logs (§3) |
| M3 | `unavailable` split by `reason` (`unresolved_role`, `no_expected_skills`, `ai_unavailable`, `empty_plan`, `anchor_timeout`) | | logs (§3) |
| M4 | Median questions answered per user who started | | SQL (§2, Q3) |
| M5 | Share of profiles with a non-empty `target_role` | | SQL (§2, Q1) |
| M6 | Share of profiles with a resolved current level | | SQL (§2, Q2) |

M5 is the one to read first. It bounds how much of the user base this feature can affect *at all* —
a Riser with no target role gets today's exact behaviour, flag on or off (acceptance A8) — and it
sizes the one-time re-resolve wave that T13's lazy backfill will produce.

## 2. SQL — computable directly from the database

Run against the environment the rollout targets. Read-only.

```sql
-- Q1 (M5): how much of the user base this feature can reach at all,
--          and therefore how big T13's backfill wave is.
SELECT count(*)                                                          AS profiles,
       count(*) FILTER (WHERE nullif(btrim(target_role), '') IS NOT NULL) AS with_target_role,
       round(100.0 * count(*) FILTER (WHERE nullif(btrim(target_role), '') IS NOT NULL)
             / nullif(count(*), 0), 1)                                    AS pct_with_target_role
FROM profiles;

-- Q2 (M6): resolution coverage today. The denominator for "could be asked anything at all":
--          getNextQuestion returns unavailable('unresolved_role') without a current level.
SELECT count(*)                                                       AS profiles,
       count(*) FILTER (WHERE resolved_current_level_id IS NOT NULL)   AS current_resolved,
       count(*) FILTER (WHERE resolved_target_level_id  IS NOT NULL)   AS target_resolved,
       count(*) FILTER (WHERE questionnaire_target_level_id IS NOT NULL) AS questionnaire_target_set
FROM profiles;
-- questionnaire_target_set MUST be 0 before rollout step 4. If it is not, the
-- synthesis flag is already on somewhere.

-- Q3 (M4): answers actually recorded, as the engagement proxy. submitAnswer()
--          upserts into user_skills with source 'baseline_questionnaire'.
WITH per_user AS (
  SELECT user_id, count(*) AS answered
  FROM user_skills
  WHERE source = 'baseline_questionnaire'
  GROUP BY user_id
)
SELECT count(*)                                              AS users_who_answered,
       min(answered), max(answered),
       percentile_cont(0.5) WITHIN GROUP (ORDER BY answered)  AS median_answered,
       percentile_cont(0.9) WITHIN GROUP (ORDER BY answered)  AS p90_answered
FROM per_user;

-- Q4: the relatedness case mix this feature will see, computed from the taxonomy
--     WITHOUT enabling anything. This is the pre-launch estimate of how much
--     traffic lands in each case, and the reference for the 20 pp drift alert.
--     Mirrors classifyRelatedness for the both-legs-present branch only.
SELECT CASE
         WHEN ct.track_id = tt.track_id                          THEN 'same_track'
         WHEN nullif(btrim(lower(ct.function)), '') IS NOT NULL
          AND btrim(lower(ct.function)) = btrim(lower(tt.function)) THEN 'same_function'
         ELSE 'different_field'
       END AS relatedness,
       count(*) AS profiles
FROM profiles p
JOIN role_levels cl ON cl.level_id = p.resolved_current_level_id
JOIN role_tracks ct ON ct.track_id = cl.track_id
JOIN role_levels tl ON tl.level_id = p.resolved_target_level_id
JOIN role_tracks tt ON tt.track_id = tl.track_id
GROUP BY 1 ORDER BY 2 DESC;
-- Caveat, and it is a big one: this only covers profiles whose TARGET already
-- resolves against the curated taxonomy. The Risers this phase exists for are
-- precisely the ones missing from this query, so read it as a floor on
-- same_track/same_function, not as the expected mix.
```

## 3. Log-derived metrics (M1–M3)

These are not in the database. The service emits structured pino lines; aggregate over the same
14-day window.

| Event | Emitted at | Use |
|---|---|---|
| `baseline.next.unavailable` (with `reason`) | `apps/backend/src/services/baseline-questionnaire.service.ts` — `unavailable()` | M2, M3 |
| `baseline.ai.http_error`, `baseline.ai.fetch_error` | same file, `fetchAiJson()` | context for `ai_unavailable` |

There is **no** success-side event today: a served question and a `complete` are not logged, so M1
cannot be computed from logs as they stand. Two honest options, and it is worth deciding this before
the capture rather than after:

1. **Recommended** — land plan task T19 first. It adds `baseline.next.planned`, which gives a
   denominator (questions served) and a `capped` flag. T19 is flag-independent and user-invisible,
   so it can ship in the pre-launch window and the baseline can be captured behind it. This costs a
   few days of window but makes M1 a measured number rather than an inferred one.
2. **Fallback** — use Q3's `user_skills` counts as the engagement proxy and state plainly that M1 is
   a proxy. Then G4 compares proxies, which is defensible only if the same proxy is used on both
   sides of the comparison.

If option 2 is taken, write that decision here, because the person checking G4 in three weeks will
not remember it.

## 4. Recording the result

Replace the Status block with:

```
Window: YYYY-MM-DD .. YYYY-MM-DD (14 days, ending before the dev synthesis enable)
Captured by: <name/role>   Captured on: YYYY-MM-DD
M1 completion rate: NN.N%      (source: <query/dashboard>)
M2 unavailable rate: NN.N%     (source: ...)
M3 by reason: unresolved_role NN.N%, no_expected_skills NN.N%, ai_unavailable NN.N%, empty_plan NN.N%, anchor_timeout NN.N%
M4 median questions answered: N
M5 profiles with target_role: NN.N%   M6 current resolved: NN.N%
Q4 case mix (floor): same_track NN%, same_function NN%, different_field NN%
```

G4's check then reads: completion rate at canary share, over 7 days, within **5 pp** of M1.
