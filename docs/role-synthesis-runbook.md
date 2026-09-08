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
