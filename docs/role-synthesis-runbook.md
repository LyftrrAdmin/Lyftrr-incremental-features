# Role synthesis — operations runbook

What to do when an LLM-synthesized role level needs inspecting, alerting on, or undoing. Written to
be followed without reading the source; if you get stuck, the runbook is wrong, not you.

**What this feature is, in two sentences.** A user whose `current_role` falls outside the six
curated technology tracks used to fail all four resolver tiers and get an error card instead of a
questionnaire. Now, once per normalized title, an LLM synthesizes a level — canonical title,
function, seniority hint and 5–8 expected skills — and it is written as **real** taxonomy rows, so
everything downstream (session planner, BARS anchors, scoring, `user_skills`) works unmodified.

**The one property to protect.** A synthetic level is reachable *only* by an exact normalized alias
match and by `level_id` hydration — never by the fuzzy tier and never by skills ranking. Two filters
enforce it (`loader._parse_taxonomy_payload` excludes synthetic levels from `_ALIAS_BASE_INDEX`, and
`role_resolution._rank_levels_by_skills` skips synthetic tracks and levels). If either is removed,
users who resolve correctly today start resolving to LLM guesses.
`apps/AI/tests/test_role_synthesis_isolation.py` fails when that happens, and has been observed to
fail — do not weaken it.

---

## 1. Is it on?

Synthesis needs **both** of these to be true, so either one turns it off:

| Switch | Where | Default |
|---|---|---|
| `ROLE_SYNTHESIS_ENABLED` | AI service environment | `false` |
| `allow_synthesis` | per request, sent by the backend's role-resolution service | `false` |

```bash
# On the server, in /home/Lyftrr
docker compose exec ai env | grep ROLE_SYNTHESIS   # nothing printed means default (off)
```

## 2. Kill switch

```bash
# Set ROLE_SYNTHESIS_ENABLED=false in the AI service environment, then:
docker compose up -d ai      # env change only; no rebuild needed
```

**Turning synthesis off does not un-resolve anyone.** Rows already written keep resolving on tier 1
(exact alias), which is the right asymmetry: the switch stops new spend and new rows, and leaves
working questionnaires working. To undo one *specific* bad row, use §5.

## 3. Inspect what has been synthesized

```sql
-- Everything ever synthesized, newest first.
SELECT s.normalized_title,
       l.level_id,
       l.canonical_title,
       l.track_id,
       s.prompt_version,
       s.model,
       s.status,
       s.created_at
FROM role_level_synthesis s
JOIN role_levels l ON l.level_id = s.level_id
ORDER BY s.created_at DESC;
```

```sql
-- Growth. Alert above 500 in month 1.
SELECT count(*) FROM role_levels WHERE is_synthetic;

-- What a given synthetic level will actually ask the user about.
SELECT skill_key, importance, min_proficiency
FROM role_level_skills
WHERE level_id = $1
ORDER BY importance, skill_key;

-- Skill keys this feature invented, as opposed to reused from the catalog.
-- A high count here is a problem: invented keys break lifter matching and pay
-- for a fresh BARS ladder each time.
SELECT key, label, created_at FROM skills WHERE verified = false ORDER BY created_at DESC;
```

```sql
-- Who is generating rows, for abuse triage. synthesized_by is nullable by
-- design; a null means the writer could not attribute the row and wrote it
-- anyway rather than losing it.
SELECT synthesized_by, count(*)
FROM role_level_synthesis
WHERE created_at >= now() - interval '7 days'
GROUP BY 1 ORDER BY 2 DESC;
```

## 4. Read the logs

Events are JSON lines on the AI service logger `app.taxonomy.role_synthesis`. **Every event carries
the normalized key, never the raw title** — raw titles appear at DEBUG only, truncated to 80
characters. That is deliberate; a title is user-authored free text.

| Event | Means |
|---|---|
| `taxonomy.synthesis.skipped` | never reached the model. `reason` says why — a gate rule, a cap, or the feature being off |
| `taxonomy.synthesis.started` | a model call is about to happen |
| `taxonomy.synthesis.completed` | validated. Carries `function_slug`, `ordinal_hint`, `skill_count`, `catalog_reused`, `retries`, `duration_ms` |
| `taxonomy.synthesis.failed` | discarded. `reason` is `invalid_after_retries`, `provider_error`, `output_title_rejected` or `function_already_curated` |
| `taxonomy.synthesis.written` | the six-row transaction committed |
| `taxonomy.synthesis.write_skipped` | this title was already synthesized; nothing was written and no model was called |
| `taxonomy.synthesis.timeout` | the stage exceeded `ROLE_SYNTHESIS_TIMEOUT_SECONDS`. Benign — see below |
| `taxonomy.synthesis.hydration_missed` | rows committed but this process could not see them. Worth investigating; the user is fine |

```bash
docker compose logs ai --since 24h | grep taxonomy.synthesis | grep -c completed
docker compose logs ai --since 24h | grep 'taxonomy.synthesis.failed'
docker compose logs ai --since 24h | grep 'taxonomy.synthesis.skipped' \
  | sed -n 's/.*"reason": "\([a-z_]*\)".*/\1/p' | sort | uniq -c | sort -rn
```

A `taxonomy.synthesis.timeout` is not an incident on its own. If the transaction committed before
the timeout fired, the user's next `/baseline/next` call resolves the title on tier 1 with no model
call; if it did not commit, nothing was written and the user sees the error card they would have
seen anyway.

## 5. Undo one bad row — use the reject path, never `DELETE`

```bash
curl -X POST "$API/api/admin/taxonomy/synthetic/<levelId>/review" \
  -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{"decision":"reject"}'
```

Three decisions are available: `promote` (make it curated), `correct` (replace its skill
expectations, keep the level and its alias) and `reject` (repoint the alias at a curated level and
delete the synthetic one). All three are idempotent — repeating one is a no-op, not an error — and
each records `role_level_synthesis.status` and `reviewed_at`, which is the source of truth for what
a human decided.

**A manual `DELETE FROM role_levels ...` is the wrong tool and will fail.**
`profiles_resolved_current_level_id_fkey` has no cascade, so the delete is refused while any profile
still points at the level. That is the constraint doing its job: it is forcing a decision about
those users rather than leaving them pointing at a deleted row. The reject path makes that decision
explicitly — it nulls `resolved_current_level_id` and clears the matching `role_resolution_meta`
entry in the same transaction, so those users simply re-resolve on their next `/baseline/next` call.

## 6. Monitoring and alerts

| Signal | Source | Alert |
|---|---|---|
| `unresolved_role` share of `/baseline/next` | phase 1's `reason` field | above 0.5% sustained |
| Syntheses per day | `taxonomy.synthesis.completed` | above the global cap, or flat week over week |
| Synthesis failure rate | `taxonomy.synthesis.failed` | above 10% |
| Synthesis p95 latency | event `duration_ms` | above 8 s |
| Synthetic `role_levels` count | `SELECT count(*) FROM role_levels WHERE is_synthetic` | above 500 in month 1 |
| Gate rejections by reason | `taxonomy.synthesis.skipped` | a spike in one reason — a normalization bug, or an abuse attempt |
| Per-user cap hits | same, `reason=per_user_daily_cap` | any user hitting it repeatedly |
| Catalog reuse rate, rolling | `role_level_skills WHERE source='llm_synthesis'` joined to `skills.verified` | below 50% |

Cost and volume bounds, all environment variables:

| Variable | Default | What it bounds |
|---|---|---|
| `ROLE_SYNTHESIS_MAX_PER_USER_PER_DAY` | 3 | one user minting taxonomy rows for everybody |
| `ROLE_SYNTHESIS_MAX_PER_DAY` | 200 | total daily spend |
| `ROLE_SYNTHESIS_TIMEOUT_SECONDS` | 8.0 | how long a user waits; sits inside the backend's own 15 s fetch timeout |
| `LLM_MAX_SCHEMA_REFLECT` | 2 | calls per synthesis is `1 + this` |

Both caps are counted from `role_level_synthesis` and checked **before** the provider is touched, so
a capped request costs nothing. If the counts cannot be read, the request is treated as capped —
fail closed.

## 7. Weekly review

The queue is what turns synthesis from a permanent crutch into a taxonomy that grew itself. Without
a named owner doing this, the taxonomy quietly becomes majority-synthetic.

```sql
SELECT s.normalized_title, l.level_id, l.canonical_title, s.created_at
FROM role_level_synthesis s
JOIN role_levels l ON l.level_id = s.level_id
WHERE s.status = 'active'
ORDER BY s.created_at;
```

For each row: promote what real users keep hitting, correct what is close but wrong, reject the
noise. Owner: the AI/taxonomy owner. **Cadence and named owner are still unassigned — spec open
question 4.**

## 8. Changing the prompt

Edit `apps/AI/app/services/taxonomy/prompts.py`, bump `PROMPT_VERSION`, and re-run the eval:

```bash
cd apps/AI && python scripts/eval_role_synthesis.py && pytest tests/test_role_synthesis_eval.py -q
```

Commit the regenerated `apps/AI/tests/reports/role_synthesis_eval.json`. A prompt change **never**
retroactively re-synthesizes anything — existing levels are stable by design, and re-synthesis is a
deliberate admin action. The report records the fixture-set hash, so a stale report fails the test
rather than passing quietly.

## 9. Re-seeding and migrations

- Both seed scripts are pure upserts with no `DELETE`, so re-seeding is safe alongside synthetic
  rows. **If a future seed script gains a prune step, it must exclude `is_synthetic` rows.**
- `infra/sql/011_synthetic_role_levels.sql` is idempotent and re-applied on every container start by
  `apps/AI/docker-entrypoint.sh`. If the container does not pick it up, deploy with
  `--build --force-recreate` — the entrypoint only applies files present in the image.
- Retention: purge `role_level_synthesis.raw_response` for rows older than 90 days; keep the row.

```sql
UPDATE role_level_synthesis
SET raw_response = NULL
WHERE created_at < now() - interval '90 days' AND raw_response IS NOT NULL;
```

## 10. Symptom → cause

| Symptom | Likely cause | What to do |
|---|---|---|
| User still sees the error card for an uncovered role | one of the two switches is off; or the title was gated | check `ROLE_SYNTHESIS_ENABLED`, then grep for `taxonomy.synthesis.skipped` and read `reason` |
| Non-English or non-Latin title always rejected | the character-class gate is Latin-only | known limitation, spec open question 3 |
| Questions render, then the first answer 500s | `skills` rows missing for the synthesized keys | that is `user_skills.skill_key → skills(key)`. It means the writer's step 3 was skipped — do not repair the rows by hand; reject the level and re-synthesize |
| A synthetic level appears for a *curated* user's title | a contamination filter was removed | run `pytest tests/test_role_synthesis_isolation.py -q` in `apps/AI`; it names the leak |
| `taxonomy.synthesis.failed reason=function_already_curated` | the model returned a function the curated taxonomy covers | not a synthesis bug — the *resolver* should have matched this title. Investigate the resolver, and consider an alias |
| Same title synthesized twice | should be impossible; `role_level_synthesis.normalized_title` is a primary key | check whether the two normalized differently — that is a normalization bug |
| Growth query climbing fast | gate too loose, or a burst of novel titles | inspect the newest rows; tighten `ROLE_SYNTHESIS_MAX_PER_DAY` while you look |

## 11. Where things live

| Thing | Path |
|---|---|
| Migration | `infra/sql/011_synthetic_role_levels.sql` |
| Prompt and version | `apps/AI/app/services/taxonomy/prompts.py` |
| Output contract | `apps/AI/app/services/taxonomy/synthesis_schemas.py` |
| Sanitation gate | `apps/AI/app/services/taxonomy/title_gate.py` |
| The LLM stage | `apps/AI/app/services/taxonomy/role_synthesis.py` |
| The six-row transaction | `apps/AI/app/services/taxonomy/synthetic_level_writer.py` |
| Router wiring | `apps/AI/app/routers/internal_taxonomy.py` |
| Contamination invariant | `apps/AI/tests/test_role_synthesis_isolation.py` |
| Eval harness and report | `apps/AI/scripts/eval_role_synthesis.py`, `apps/AI/tests/reports/role_synthesis_eval.json` |

---

## 12. Target-role readiness (phase 3)

What changes: the baseline questionnaire asks about the Riser's **goal** role rather than their
current one. The goal role's level is synthesized when it is not in the curated taxonomy — the same
machinery as above, pointed at a second title.

**The one property to protect here.** A synthetic level must never reach
`profiles.resolved_target_level_id`. The trajectory and the Reality Check score the Riser's *goal*
against that column; a level an LLM invented for "CTO" is not a goal anyone can be measured against.
That is why there is a third column, `profiles.questionnaire_target_level_id`, which only the
questionnaire reads.

This is not theoretical, and it is worth knowing why the guard exists. Synthesis writes a
`role_aliases` row, and exact alias lookup is reachable for synthetic levels by design — that row
*is* the cache. Alias lookup does not know which leg is asking. So before this guard, a Riser whose
*current* role had been synthesized created an alias, and any Riser who later named that same title
as their **goal** resolved straight onto the synthetic level. `_split_target_resolution()` in
`apps/AI/app/routers/internal_taxonomy.py` is what prevents it; a curated level serves both legs, a
synthetic one serves only the questionnaire.

### 12.0 Apply migration 012 FIRST — before the api service deploys

This is an ordering requirement, not a formality, and getting it wrong breaks the site for everyone
rather than degrading quietly.

The backend's phase-3 code reads and writes `profiles.questionnaire_target_level_id`
**unconditionally** — it is not behind `TARGET_ROLE_READINESS_ENABLED`. And nothing in the backend
creates that column: `infra/sql/*` owns these tables and is applied by the **AI container's**
entrypoint, while the backend's own drizzle migrations never touch them. So if the api service ships
before the AI container rebuilds, every role resolution and every `/api/baseline/next` call fails
with an undefined-column error.

```bash
# 1. Apply it (idempotent -- safe to re-run, and the AI container re-applies it anyway)
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f infra/sql/012_questionnaire_target_level.sql

# 2. Prove it landed BEFORE deploying the api service
psql "$DATABASE_URL" -c "
  select
    (select count(*) from information_schema.columns
      where table_name='profiles' and column_name='questionnaire_target_level_id') as profiles_col,
    (select count(*) from information_schema.columns
      where table_name='role_level_synthesis' and column_name='synthesis_origin') as synth_col;"
# both must be 1
```

Phase 2 carries the same coupling — `role_level_synthesis` and `is_synthetic` are also created only
by `infra/sql` — but there it only reaches the admin editorial screen. Phase 3 puts it on the path
every Riser takes, which is why it gets its own step here.

Running the local stack directly (uvicorn, not the container) applies no `infra/sql` at all, so the
same step is a prerequisite there. See `my_docs/docs/local-stack-runbook.md`.

### 12.1 Is it on?

Two independent switches, on purpose. The first is expensive and irreversible (it writes rows); the
second is what Risers actually see. Turn on the first, let it soak, then the second.

| Switch | Where | Default | Effect |
|---|---|---|---|
| `ROLE_SYNTHESIS_TARGET_ENABLED` | AI service environment | `false` | whether goal-role levels get synthesized at all |
| `allow_target_synthesis` | per request, sent by the backend | `false` (sent as `true`) | the backend always opts in; the AI env var is the real gate |
| `TARGET_ROLE_READINESS_ENABLED` | backend environment | `false` | whether the questionnaire uses the goal-role pool |

```bash
# On the server, in /home/Lyftrr
docker compose exec ai env | grep ROLE_SYNTHESIS_TARGET       # nothing = off
docker compose exec api env | grep TARGET_ROLE_READINESS      # nothing = off
```

`ROLE_SYNTHESIS_ENABLED` (§1) must also be true — the target stage reuses the same provider path and
the same daily caps.

### 12.2 Kill switches, and which one to reach for

Match the switch to the symptom. Neither needs a rebuild, and neither is retroactive.

| Symptom | Switch | Blast radius |
|---|---|---|
| The questions are wrong, irrelevant, or Risers are complaining | `TARGET_ROLE_READINESS_ENABLED=false` on the **api** service | Instant return to current-role questions. Synthetic goal levels stay in the database, harmlessly — nothing reads them |
| Synthesis is failing, slow, or costing too much | `ROLE_SYNTHESIS_TARGET_ENABLED=false` on the **ai** service | No new goal levels are written. Existing ones keep serving from the alias cache, so questionnaires that already work keep working |
| One specific goal level is nonsense | Reject it — §5, unchanged | That level is deleted, referencing profiles are cleared, and those Risers fall back to current-role questions on their next question |

```bash
# questions wrong -> stop reading the goal pool
docker compose up -d api

# synthesis wrong -> stop writing goal levels
docker compose up -d ai
```

A Riser mid-questionnaire re-plans on their next question, because the plan is a pure function of
(expected skills, known skills) and known is read live. Nothing is lost: answers are keyed on
(user, skill) and are not level-scoped, so every answer already given still counts.

### 12.3 Inspect what is happening

```sql
-- Which legs have been synthesized. Read `synthesis_origin` as "the leg that
-- synthesized this title FIRST" -- normalized_title is the primary key and a
-- repeat request takes the cache-hit path, so a row marked 'current' may well
-- also be somebody's goal.
SELECT synthesis_origin, status, count(*)
FROM role_level_synthesis
GROUP BY 1, 2 ORDER BY 3 DESC;

-- Coverage: how many Risers have a goal-role level to be asked about.
SELECT count(*)                                                          AS profiles,
       count(*) FILTER (WHERE nullif(btrim(target_role), '') IS NOT NULL) AS with_goal,
       count(*) FILTER (WHERE questionnaire_target_level_id IS NOT NULL)  AS with_goal_level
FROM profiles;

-- THE BACKFILL BACKLOG. Risers who named a goal but have no goal level yet.
-- Each one costs a single re-resolve on their next /api/baseline/next, once.
-- Expect this to fall steadily after the flag goes on; if it does not, target
-- synthesis is failing or capped -- check §12.4.
SELECT count(*) FROM profiles
WHERE nullif(btrim(target_role), '') IS NOT NULL
  AND questionnaire_target_level_id IS NULL;

-- THE ALARM QUERY. Must always be 0 for an aspirational goal. A non-zero result
-- means a synthetic level reached the trajectory column and the Reality Check is
-- scoring goals against an invention.
SELECT p.user_id
FROM profiles p
JOIN role_levels l ON l.level_id = p.resolved_target_level_id
WHERE l.is_synthetic;
```

If that last query ever returns a row: set `TARGET_ROLE_READINESS_ENABLED=false`, null the column for
those profiles (`UPDATE profiles SET resolved_target_level_id = NULL WHERE user_id = ...`), and treat
it as a release blocker. The tests that are supposed to make it impossible are
`apps/backend/src/services/__tests__/target-readiness-invariants.test.ts` and the two leak tests in
`apps/AI/tests/test_internal_taxonomy_resolve.py`.

### 12.4 Read the logs

New events, all on the api service. Ids and reasons only — no role titles, by design.

| Event | Means | What to do |
|---|---|---|
| `baseline.next.planned` | one question was planned. Carries `relatedness`, `poolSource`, `poolSize`, `origin`, `capped` | the case mix is the thing to watch; see below |
| `baseline.next.pool_fallback` `reason=no_expectation_rows` | the goal level exists but carries no skills. **A synthesis-quality problem** | inspect that level; reject it (§5) if it is junk |
| `baseline.next.pool_fallback` `reason=no_target_level` | no goal level at all. **A gate, cap, title-rejection or timeout problem** | check §12.1, then `taxonomy.synthesis.*` for the reason |
| `baseline.next.target_backfill` | a profile was re-resolved to acquire a goal level. `acquired` says whether it worked | a burst is expected right after enabling; a steady stream is not |

The two `pool_fallback` reasons look alike and have different fixes, which is why they are separate
values. Do not aggregate them together.

```bash
docker compose logs api --since 1h | grep baseline.next.pool_fallback | tail -20
docker compose logs api --since 1h | grep baseline.next.planned \
  | grep -o '"relatedness":"[a-z_]*"' | sort | uniq -c    # the case mix
```

### 12.5 Alerts

| Signal | Threshold | Why it matters |
|---|---|---|
| `taxonomy.synthesis.failed` (either leg) | > 10% of `started` over 1 h | §6's existing alert; the events now carry `leg`, so split by it |
| `baseline.next.pool_fallback` | > 25% of planned questions, for a cohort that has goal roles | the feature is nominally on and mostly not working |
| Case mix shift (`relatedness` on `baseline.next.planned`) | any 20 pp week-over-week move | both cost and question difficulty move with the mix; a sudden shift usually means an onboarding change, not a taxonomy one |
| Resolve p95 | > 18 s | the backend aborts at 20 s and discards work the AI service has already committed |
| `role_level_synthesis` row growth | > 2x the phase-2 daily rate | two legs now synthesize, so some rise is expected; 2x is not |
| Questionnaire completion rate | > 5 pp below the pre-launch baseline, 3-day rolling | the guardrail the rollout gates on. The baseline lives in `docs/phase3-baseline-metrics.md` |

### 12.6 Two things that will look like bugs and are not

**"The cap is set to 8 but Risers get asked more than 8 questions."** Correct and expected. The
backend serves one question per call and re-plans every time, so `maxSkills` cannot limit a session
— it only makes `remainingCount` and `timeboxed` meaningful. The sitting is capped by the client,
which is the only component that knows how many questions have been answered just now. A Riser who
presses "Keep going" starts a fresh sitting, deliberately.

**"`min_proficiency` is 1 everywhere, so the goal role's bar is the same as the current role's."**
Also correct today. Every curated `role_level_skills` row has `min_proficiency = 1` — the seed JSON
carries no such field and both the loader and the DDL default it to 1. So "the goal sets the bar"
only has teeth for *synthesized* goal levels, where the model does choose bars. Backfilling the
curated levels is a separate data task and changes questionnaire behaviour independently of this
feature.

### 12.7 Rolling it out, in order

The order is the point: the expensive, irreversible half gets proven while the visible half is still
off.

1. Capture the pre-launch baseline (`docs/phase3-baseline-metrics.md`) — **before anything is
   enabled**, because enabling starts moving the number.
2. `ROLE_SYNTHESIS_TARGET_ENABLED=true` on dev. Goal levels start being written; the alias cache
   warms; the editorial queue fills. **Risers see no change.**
3. Soak 3 days. Watch `taxonomy.synthesis.*`, row growth, resolve p95, and the backfill backlog
   query. Review the new goal levels in the editorial queue, target-origin first.
4. `TARGET_ROLE_READINESS_ENABLED=true` on dev. Now the questions change.
5. Soak 3 days, then canary a small share in production, then full rollout once completion rate
   holds within 5 pp of the baseline over 7 days.

Roll back by reversing whichever step matches the symptom (§12.2). Neither flag is retroactive, so
rolling back is a restart, not a repair.
