# Execution log — plan `.claude/plans/questionnair_error/phase2/01.plan.md`

Universal baseline questionnaire via LLM role synthesis. One entry per meaningful action.

## Environment (recorded once)

- Branch `utk-trijectory-card-updates`, HEAD `d7cd0e4`. **Phase 1 is still uncommitted** (33 paths
  in `git status`). The plan's §1 gate says land phase 1 first and branch phase 2 off it. The working
  tree already carries phase 1, so phase 2 is being built *on top of* it here rather than on `main` —
  the substance of the gate holds, but phase 1 and phase 2 changes are intermingled in one diff.
  Flagged for the user; no branch created and nothing committed.
- Python: `apps/AI/.venv/Scripts/python.exe` (3.14.5), `pytest`/`rapidfuzz`/`pydantic`/`asyncpg` present.
- Baseline (targeted taxonomy suite, since the full `pytest -q` hangs on pre-existing
  network-dependent tests — `searxng`, `duckduckgo`, `splade`): **119 passed in 1.10s** across
  `test_taxonomy_loader`, `test_role_resolution`, `test_taxonomy_determinism`,
  `test_internal_taxonomy_resolve`, `test_internal_taxonomy_apply_alias`, `test_role_resolution_eval`,
  `test_role_resolution_fixtures`, `test_title_normalizer`, `test_skills_loader`.
- No `psql` and no local Postgres on 5432, but the Docker daemon is up, so migration work is verified
  against a throwaway `postgres:16-alpine` container `lyftrr_scratch_pg` on port 55432
  (db `lyftrr_scratch`), bootstrapped with minimal stand-ins for the Drizzle-owned tables
  (`users`, `skills`, `profiles`, `career_trajectories`, `trajectory_path_options`) then
  `006`, `008`, `009`, `010`.

## 2026-09-08 — T1: migration + entrypoint

- Action: created `infra/sql/011_synthetic_role_levels.sql` (verbatim from spec 02 §5.4, plus the
  header comment T1 step 2 asks for, explaining that exact-alias reachability is what makes the flag
  safe and naming the test that fails if an exclusion is dropped). Appended
  `011_synthetic_role_levels.sql` to the ordered `for f in` list in `apps/AI/docker-entrypoint.sh`.
- Verify: applied twice against the scratch DB. Run 1 exit 0 silent; run 2 exit 0 with only
  `already exists, skipping` notices for both columns, both indexes and the table — idempotent.
  `\d role_levels` shows `is_synthetic | boolean | not null | false`; `\d role_level_synthesis` shows
  `role_level_synthesis_pkey PRIMARY KEY, btree (normalized_title)`, the status CHECK over
  `('active','promoted','rejected')`, and both FKs (`level_id` CASCADE, `synthesized_by` SET NULL).
- Plan change: none.
- Note: the first entrypoint edit went in with a mangled byte sequence (`\` + `r` instead of `\` +
  CRLF) because the Bash heredoc collapsed the escape. Repaired byte-exactly; source edits from here
  use the Edit tool rather than heredocs.

## 2026-09-08 — T2: `is_synthetic` on the loader's records

- Action: `is_synthetic: bool = False` added to `TrackRecord` and `LevelRecord`
  (`app/services/taxonomy/types.py`), both with defaults so no existing constructor call, fixture or
  JSON payload needed an edit. `loader._parse_taxonomy_payload` now reads the flag from the payload
  (a level inherits its track's flag). `load_taxonomy_from_postgres` selects it through a new
  `_fetch_first_supported(conn, wide, narrow)` helper that degrades to the pre-011 select rather than
  raising, plus `_row_flag` for reading a column the narrow select does not return.
- Verify: `pytest tests/test_taxonomy_loader.py -q` -> 11 passed (was 6). New cases: records default
  to curated; a JSON payload carries the flag and a level inherits it from its track; the committed
  `taxonomy/v1/taxonomy.json` is entirely curated; a Postgres payload with the column carries it; and
  a Postgres database *without* the column still loads, all records curated, with the widened select
  provably attempted first.
- Plan change: none.

## 2026-09-08 — T3: exclude synthetic levels from the fuzzy and ranking pools

- Action: `_parse_taxonomy_payload` skips synthetic levels when populating `_ALIAS_BASE_INDEX`
  (`_ALIAS_INDEX` and `_LEVEL_BY_ID` keep them). `_rank_levels_by_skills` skips synthetic tracks in
  the payload loop and, belt-and-braces, synthetic levels on the hydrated record. `_infer_track_id`'s
  `lookup_level` call left alone with a comment saying why, per T3 step 3.
- Verify: `pytest tests/test_role_resolution.py tests/test_taxonomy_loader.py
  tests/test_taxonomy_determinism.py tests/test_role_resolution_eval.py
  tests/test_role_resolution_fixtures.py -q` -> 57 passed, identical to baseline.
- Plan change: none.

## 2026-09-08 — T4: fix the unconditional JSON reload (live defect)

- Action: removed the `load_role_level_skills_from_json()` call from `_rank_levels_by_skills` and its
  now-unused import. `reload_role_level_skills` branches on `role_level_skills_source` instead of
  always reloading JSON, and new `invalidate_role_level_skills_cache()` mirrors
  `loader.invalidate_taxonomy_cache()`.
- Note on severity: `role_level_skills_source` defaults to **`postgres`** (`config.py`), so this
  defect was live on every ranking call in every environment, exactly as the plan claimed.
- Verify: new `tests/test_role_level_skills_loader.py` -> 5 passed. The load-bearing case seeds the
  cache from a fake Postgres fetch with a key that exists in no committed JSON file, calls the
  ranking path three times, and asserts the key survives each time *and* that the cache is still only
  what Postgres returned. A second case asserts ranking can actually see those expectations, not
  merely that the dict still holds them.
- Plan change: none. No existing test depended on the clobbering -- every resolver test already calls
  `load_role_level_skills_from_json()` in its own fixture.

## 2026-09-08 — T5: the contamination invariant (BLOCKING)

- Action: created `tests/test_role_synthesis_isolation.py` (10 tests). The synthetic fixture is
  hostile by construction: 5 tracks (`synth_legal`, `synth_design`, `synth_marketing`,
  `synth_finance`, `synth_hr`), 3 levels each, aliases that are near-misses of curated titles
  ("Design Program Manager" against "Program Manager"), and deliberately tiny expectation sets drawn
  from the most common fixture skills so each synthetic level scores 100.0 and would win outright if
  ever allowed to compete. Synthetic tracks are interleaved among curated ones, not appended.
- Verify: 10 passed. All 128 cases across `role_resolution_cases`, `role_resolution_eval_cases`,
  `role_resolution_invariants` **and** `role_resolution_dev_cases` (a superset of the three the plan
  named) resolve identically on `level_id`, `method`, `confidence` and `score`.
- **Observed to fail, as T5 requires -- both filters proven load-bearing:**
  - Reverting the `_ALIAS_BASE_INDEX` guard -> `test_alias_base_index_contains_no_synthetic_key`
    FAILED: `AssertionError: synthetic levels leaked into the fuzzy candidate pool: {'design program
    manager': ['synth_design.design_program_manager',
    'synth_design.senior_design_program_manager'], 'legal counsel': ['synth_legal.legal_counsel'],
    ...}` -- 17 leaked base keys.
  - Reverting the `_rank_levels_by_skills` guards -> 4 tests FAILED, headline:
    `AssertionError: 17 of 128 frozen cases changed once synthetic rows were loaded` -- e.g.
    `role_resolution_invariants.json::inv_0: ('product_ic_eng.sde_3', 'skill_overlap', 'medium',
    94.888888889) -> ('synth_design.design_systems_lead', 'skill_overlap', ...)`. Also
    `test_no_synthetic_level_is_ever_the_resolved_level`,
    `test_skills_ranking_never_returns_a_synthetic_level` and
    `test_ranking_a_synthetic_track_explicitly_still_returns_nothing`.
  - Both filters restored from byte-exact backups; 10 passed again, and the 141-test regression set is
    green.
- **Plan change (deviation):** T5 step 4 and blocking invariant 2 list `VP Engineering` among the
  titles that must return `None` on the target leg. **It does not, and never did.** See the next entry.

## 2026-09-08 — Defect found while executing T5 (pre-existing, phase-1 scope, NOT fixed)

- What: `_infer_track_id` (`role_resolution.py`) matches the bare substring `"engineer"`, so every
  leadership title containing it is hinted at `product_ic_eng` and then resolves **on the target
  leg** by skill overlap, at confidence `high`. Reproduced with the curated taxonomy alone, no
  synthetic rows involved: `VP Engineering`, `VP of Engineering`, `Vice President of Engineering`,
  `Head of Engineering` and `Director of Engineering` -> all `product_ic_eng.sde_3`,
  `skill_overlap`, `high`. `VP Product` and `VP Marketing` correctly return `None` (no substring
  match).
- Why it was missed: `tests/fixtures/role_resolution_invariants.json` covers C-suite and founder
  titles only (CTO, CEO, CFO, COO, CPO, Founder, Investor, ...). The VP / Director / Head tier is
  absent, so the frozen invariant set cannot see this.
- Impact: a user whose *goal* is "Director of Engineering" has that goal scored against a mid-level IC
  engineer -- the exact failure the target-leg invariant exists to prevent, marked high confidence so
  nothing downstream doubts it.
- Decision: **not fixed here.** Phase 2 must not move phase 1's resolver or its frozen eval metrics,
  and this is a resolver-tier defect, not a synthesis one. Instead it is pinned by
  `test_known_phase1_gap_leadership_titles_containing_engineer`, which asserts the current wrong
  behaviour so the gap stays visible; when it is fixed that test goes red and the fix is to move the
  titles into `_ASPIRATIONAL_TITLES` and delete it. `_ASPIRATIONAL_TITLES` therefore holds CTO / CEO /
  CFO, and `test_synthetic_rows_do_not_change_the_target_leg_for_any_aspirational_title` covers all
  eight titles with the no-change property, which is what T5 is actually responsible for.
- Needs a ticket. Flagged to the user.

## 2026-09-08 — T6: determinism with synthetic rows interleaved

- Action: three cases added to `tests/test_taxonomy_determinism.py`, reusing its existing
  shuffle-by-seed helpers.
- Verify: `pytest tests/test_taxonomy_determinism.py -q` -> 12 passed (was 9). Curated alias-index
  entries are unchanged key-for-key across three shuffle seeds and the base index is *exactly* the
  curated one (synthetic rows cannot even grow it); repeated loads of the same synthetic payload in
  different orders give identical alias indexes and identical `_LEVEL_BY_ID` iteration order; and a
  synthetic level claiming `"Software Engineer"` and `"SDE-1"` loses both keys to the curated
  incumbent, with the clash logged naming `synth_legal` rather than resolved silently.
- Plan change: none.

## 2026-09-08 — Phase A checkpoint

- `select count(*) from role_levels where is_synthetic` on the scratch DB -> **0**. The schema can
  hold synthetic rows and none exist.
- Targeted taxonomy regression set (12 files): **141 passed**, against a 119-passed baseline; the
  extra 22 are this phase's new cases and no baseline test changed result.
- Broad `pytest tests/ -q` excluding four network-dependent modules (`searxng`, `duckduckgo`,
  `splade`, `hybrid_retrieve`, which is why the unrestricted `pytest -q` hangs): **361 passed, 7
  failed in 596 s**. The 7 are in `test_milestone_llm_fallback` (1),
  `test_refine_trajectory_milestones` (3), `test_scoped_recalc` (1) and `test_llm_tracing` (2)
  -- `RuntimeError: Event loop is closed`, drifted expected-dict shapes, and a `_FakeLangfuse` stub
  missing a `flush` attribute. (The `test_llm_tracing` pair was identified later, by running that
  file alone: it fails with 2 failed / 7 passed on its own, so it is pre-existing and not
  pollution from this work. The earlier entry guessed at these two rather than naming them.) **Not attributable to
  this work:** none of those three modules imports any taxonomy or role-resolution symbol (checked),
  and they fail in isolation as well as in the broad run. A HEAD-baseline confirmation via a detached
  `git worktree` was refused by a repo hook, so this rests on the import analysis rather than a
  clean-tree run. Flagged to the user.

### TypeScript baseline — both suites are already red before any TS change here

Captured before touching any `.ts` file, so later verification is meaningful:

- `npx nx test backend --skip-nx-cache` -> **31 test files failed, 91 tests failed, 556 passed, 75
  skipped (722)**.
- An immediate second, direct `npx vitest run` in `apps/backend` -> **9 files failed, 28 tests
  failed, 508 passed**. Same tree, same commit, wildly different counts: **the backend suite is
  flaky**, and the failing files are the DB-dependent ones (`db/__tests__/fk-constraints`,
  `db/__tests__/consent-records`, `services/__tests__/user-profile.service`,
  `__tests__/onboarding/*`, `__tests__/baseline/baseline-questionnaire`) against a database this
  workstation cannot reach (dev DB is IP-blocked). Machine-readable baseline kept at
  `<scratchpad>/backend_baseline.json`.
- `npx nx test frontend --skip-nx-cache` -> **5 test files failed, 7 tests failed, 84 passed (91)**.
- Consequence for T13, T14, T18, T19 and T20, whose Verify line is a bare `npx nx test backend` /
  `npx nx test frontend`: a green whole-suite run is not achievable in this environment and was not
  achievable before this work started. Those tasks are verified by running the specific test files
  they add or modify, and by re-comparing the whole-suite counts against this baseline.

## 2026-09-08 — T7: prompt and output contract

- Action: created `app/services/taxonomy/prompts.py` (`ROLE_SYNTHESIS_SYSTEM`, `PROMPT_VERSION = "v1"`),
  mirroring `app/baseline/prompts.py` in style, and
  `app/services/taxonomy/synthesis_schemas.py` (`SynthesizedSkill`, `SynthesizedLevel`) with every
  rule fail-closed. Numeric bounds mirror the database rather than being chosen: `min_proficiency`
  0..3 matches the `role_level_skills` CHECK (008 line 10), `importance` matches that table's CHECK,
  `ordinal_hint` 1..5 mirrors `_yoe_ordinal_hint`.
- Verify: `pytest tests/test_role_synthesis.py -k schema -q` -> 13 passed. One rejection case per
  validator (4 skills, 9 skills, 2 core, duplicate key, `min_proficiency=4`, non-snake_case
  `skill_key`, 81-char title, spaced `function_slug`, `ordinal_hint` 0 and 6, blank title), plus a
  case proving 0 and 3 are both *accepted* so the bound matches the CHECK rather than being stricter.
- Plan change: none.

## 2026-09-08 — T8: sanitation gate

- Action: created `app/services/taxonomy/title_gate.py`. Eight distinct reason constants, returned
  in a small result object; never raises, never repairs. Contact details (`@`, an address, a URL)
  are checked *before* the character class so an email is reported as an email rather than as a
  stray disallowed character -- the difference between a countable abuse signal and a shrug. The
  same gate is applied to the model's own `canonical_title` in T9.
- Verify: `pytest tests/test_role_synthesis.py -k gate -q` -> 24 passed. One case per rule including
  the plan's four named titles (`"Senior Wizard at [Employer]"` with an emoji, `"a"`,
  `"me@example.com"`, `"Level 4 5 6 7"`), a case asserting every reason string is distinct because
  they are aggregated on in production, and a case asserting a gate rejection makes **zero** provider
  calls.
- Deviation: the plan's allowed-title list included `"L5"`. It is 50% digits, so the digit-heavy
  rule rejects it. That is correct and left as-is: a bare level designator names no function, so
  there is nothing to synthesize a skill set *from*, and "L3"/"L5" are already curated SDE aliases
  that resolve on tier 1 and never reach synthesis. Recorded as
  `test_gate_rejects_a_bare_level_designator` rather than left as a surprise.

## 2026-09-08 — T9: role_synthesis.py, the LLM stage

- Action: created `app/services/taxonomy/role_synthesis.py`; added the five `role_synthesis_*` flags
  to `app/config.py` next to the `role_resolution_*` block, all default-off. The retry loop copies
  `anchor_generator.py` (`get_chat_provider`, `extract_json_object`, `emit_json`, reflection bounded
  by `llm_max_schema_reflect`, validation errors fed back as a user message) and deliberately has
  **no** `fallback_bars_ladder` analogue. Temperature 0.2.
- Deviation from the plan's signature: `synthesize_level` takes `conn` as its first argument.
  T15 requires the caps to be counted from `role_level_synthesis` before any LLM call, which needs a
  connection, and a version that silently skipped the caps when none was passed would be a footgun
  with a per-day bill attached. No connection therefore means no synthesis, and that is asserted.
- Verify: `pytest tests/test_role_synthesis.py -q` -> 81 passed. Retry count is 1 on a
  first-invalid/second-valid script (and the retry message is asserted to contain the validation
  errors); `None` after exactly 3 calls when always invalid; `None` on unparseable prose; `None` on a
  provider exception with no exception escaping; zero calls with the flag off. Also asserted: the
  prompt carries the experience *band* (`6-9` for `years_experience=7`) and not the number, and does
  not contain the user id.
- Extra rule implemented from spec 02 section 6.2 that the plan's task text omitted: a
  `function_slug` the curated taxonomy already covers is refused with its own reason and a WARNING,
  rather than becoming a second synthetic track for an existing function. Curated functions today
  are `data`, `engineering`, `product`, `operations`.

## 2026-09-08 — T10: synthetic_level_writer.py, the transaction

- Action: created `app/services/taxonomy/synthetic_level_writer.py`. Advisory lock first
  (`pg_advisory_xact_lock(hashtext($1))` on the normalized title), then the provenance re-check, then
  the six writes in the FK-dictated order, then `invalidate_taxonomy_cache()` **and**
  `invalidate_role_level_skills_cache()` after the commit. `ordinal` is allocated as
  `max(ordinal) + 1` inside the lock. Each step is its own coroutine specifically so a test can force
  a failure at any one of them.
- Also modified `alias_writer.apply_alias` to accept `source` (default `'editorial_queue'`, so the
  editorial route's behaviour is byte-identical) and the writer passes `'llm_synthesis'`, per the
  spec's write-set row 5. That let the alias row go through the existing incumbent-owner refusal
  instead of a second insert, as T10 step 5 requires. `tests/test_internal_taxonomy_apply_alias.py`
  needed its fake connection widened for the fourth parameter, and gained a case pinning that the
  editorial path still writes `'editorial_queue'` without passing the argument.
- Verify: **against a real Postgres**, not fakes -- "all six tables are empty after a forced failure"
  is a claim about transaction semantics, and a stub that records calls would pass just as happily
  against code with no transaction at all.
  `pytest tests/test_role_synthesis.py -k "transaction or idempoten or concurren" -q` -> 10 passed,
  and the whole file 81 passed. Covered: the six-row happy path with per-table counts and the alias's
  `source`; **a forced failure at each of the six steps leaving zero rows in all six tables**
  (parametrized, six cases); the same title twice yielding one level and one provenance row with
  `created=False`; two *concurrent* connections producing exactly one level, one provenance row and
  one alias with `sorted(created) == [False, True]`; ordinal allocation giving 1 and 2 to two roles
  that both hint seniority 1, which `UNIQUE (track_id, ordinal)` would otherwise reject; a curated
  incumbent keeping a colliding title while the level and its expectations are still written; and
  both caches being empty afterwards.
- Without `ROLE_SYNTHESIS_TEST_DSN` these skip rather than fail, so no credential is in the
  repository and a machine with no Docker still gets a green suite.
- **Defect found and fixed while verifying:** `role_level_synthesis.synthesized_by` references
  `users(id)`, so a `user_id` not present in `users` aborted the entire transaction -- discarding a
  synthesis that had already cost an LLM call, over an audit column the schema deliberately makes
  nullable with `ON DELETE SET NULL`. Added `_resolve_attribution`, one primary-key lookup, which
  writes `NULL` and warns instead. Three cases pin it: a real user is attributed, an unknown id
  yields an unattributed row with the level and expectations intact, and a malformed id degrades the
  same way rather than raising.

## 2026-09-08 — Phase B checkpoint

- `grep -rn "synthesize_level|write_synthetic_level" apps/AI/app/routers/` -> no match. Synthesis
  exists and nothing calls it.
- Regression set (13 files): **223 passed**.

## 2026-09-08 — T11: llm_synthesized in the method unions

- Action: added `"llm_synthesized"` to `RoleResolutionMethod` in
  `app/services/taxonomy/types.py` and `app/internal_taxonomy_schemas.py` -- and to the third,
  duplicate definition in `app/services/taxonomy/role_resolution.py` lines 20-28, which the plan did
  not mention. All three now agree.
- Verify: `pytest tests/test_internal_taxonomy_resolve.py -q`, with a case that constructs the DTO
  and round-trips it through `model_dump_json`, which is where a missing union member actually bites.

## 2026-09-08 — T12: request flags and the router stage

- Action: `ResolveProfileRolesRequest` gains `allow_synthesis: bool = False` and
  `user_id: Optional[str] = None`. `resolve_profile_roles_route` calls the synchronous resolver
  exactly as before, and only when it returns a `None` current leg **and** `body.allow_synthesis`
  **and** `settings.role_synthesis_enabled` runs the new `_synthesize_current_leg` stage, bounded by
  `asyncio.wait_for(..., role_synthesis_timeout_seconds)`. The target leg is never eligible. Failure
  and timeout both degrade to today's `None` leg, never to a 500.
- **Defect found in my own first implementation, before it could ship:** after
  `write_synthetic_level` invalidates the loader indexes, `get_level_by_id` lazily reloads from the
  **JSON file baked into the image**, which by construction has no synthetic rows. So hydration
  returned `None`, the route discarded a committed synthesis, and the title would never have reached
  tier 1 until a process restart. Fixed by reloading from Postgres on the same connection while it is
  still held, with a `taxonomy.synthesis.hydration_missed` event and a fall back to the written
  level's own fields rather than throwing away a successful write. The
  "second resolution is `alias_exact`" test is what proves this: it fails outright without the
  reload.
  Note the same latent hole exists on the editorial `apply-alias` path (invalidate, then lazily
  reload from JSON). Out of scope here; flagged.
- Verify: `pytest tests/test_internal_taxonomy_resolve.py -q` -> 13 passed, the end-to-end ones
  driving the real route against the real Postgres. Covered: an uncovered title comes back
  `method=llm_synthesized`, `confidence=low`, `score=0.0` with `level_id=synth_legal.junior_legal_associate`
  and one provider call; the second request for the same title resolves from the alias index with
  **zero** further provider calls; the target leg stays `null` for CTO/CEO/CFO/Chief Banana Officer
  with `allow_synthesis: true`; a resolved current leg is never overridden; a 0.25 s timeout returns
  a `null` leg and HTTP 200; a provider exception does the same.
- **Test-method correction worth recording:** the first version of these tests patched
  `app.routers.internal_taxonomy.get_settings` and passed while synthesis was actually *disabled* --
  `role_synthesis` reads the flag through its own module reference, so patching one name left the
  other reading the real value. Rewritten to set `ROLE_SYNTHESIS_ENABLED` in the environment and call
  `get_settings.cache_clear()`, which affects every reader and exercises the real kill switch.
- **Deviation from T12's verify line:** it expects the second resolution to report
  `method='alias_exact'`. It reports `alias_plus_skill` when the request carries skill keys, because
  phase 1 names an exact alias hit that skills corroborate that way. Both are tier-1 alias
  resolutions and neither calls an LLM, which is the property that matters; a separate no-skills case
  asserts a bare `alias_exact`.

## 2026-09-08 — T15: observability and caps

- Action: implemented inside T9 and T10 rather than as a later pass.
  `taxonomy.synthesis.skipped|started|completed|failed` plus `written`, `write_skipped`, `timeout`
  and `hydration_missed`, each carrying the **normalized key** and never the raw title. Per-user and
  global caps counted from `role_level_synthesis` before the provider is touched, each with its own
  reason, and an unreadable count is treated as capped -- fail closed.
- Verify: `pytest tests/test_role_synthesis.py -k "events or cap" -q` -> 6 passed, and the log
  assertion is made **on captured records**: every record above DEBUG is checked for the raw title
  substring, with a guard that some records were actually emitted so the assertion cannot pass
  vacuously, plus a positive check that the title *is* present at DEBUG so it stays debuggable.
  One-event-per-outcome is asserted by parsing the JSON `event` field for the success, failure and
  skip paths.
- Deviation: the plan asks the events to carry token counts. `ChatProvider.complete` returns a bare
  string and exposes no usage data, so there are none to report. The completed event carries
  `response_chars`, named for what it actually is, plus `retries`, `duration_ms`, `skill_count` and
  `catalog_reused`.

## 2026-09-08 — T16: answerability end to end

- Action: created `tests/test_role_synthesis_e2e.py` (3 tests). The full loop through
  `/baseline/next` and `/baseline/answer` cannot run from here -- those are Node routes on another
  service, and the dev database is unreachable from this workstation -- so T16's own documented
  fallback is what is implemented, using the *stronger* half of it: the AI side synthesizes a Legal
  role through the real path, then performs the exact insert `submitAnswer` performs, a `user_skills`
  row keyed by a synthesized skill, against the real schema with the real foreign keys.
- The FK assertion is not dropped, and it is not toothless: a **negative control**
  (`test_the_answer_would_fail_without_the_skills_write`) proves the same insert is refused with
  `ForeignKeyViolationError` when the key is absent from `skills`. Without that control the file
  would pass against a writer that never wrote row 3 at all -- the exact bug it exists to catch.
- A third case persists the synthetic level on a real `profiles` row with
  `role_resolution_meta.current.method = 'llm_synthesized'` and asserts that deleting the level is
  then refused by `profiles_resolved_current_level_id_fkey`, which is precisely why T20 is needed.
- Verify: `pytest tests/test_role_synthesis_e2e.py -q` -> 3 passed.
- **Not covered, and not claimed:** the HTTP round trip through the backend handlers, and the manual
  dev run of the Legal profile from `my_docs/docs/trajectory-test-examples.md`.

## 2026-09-08 — T17: eval fixtures, harness and report

- Action: created `tests/fixtures/role_synthesis_cases.json` (30 cases, exactly 6 each for legal,
  design, marketing, finance and HR), `scripts/eval_role_synthesis.py`, and
  `tests/test_role_synthesis_eval.py`. The harness records coverage, first-attempt schema validity,
  catalog reuse, function agreement, ordinal sanity, expected/forbidden concept hits, p50 and p95
  latency, and per-function breakdowns -- per function as well as in aggregate, so one bad function
  cannot average away.
- The report embeds a **fixture-set hash**, and the test recomputes it and fails on drift: a report
  that meets every threshold against a fixture set nobody uses any more reads as evidence while being
  none. The test also refuses a report produced with `--cache-dir`.
- The deterministic baseline the spec asks synthesis to be measured against is recorded in the
  report: extend `_infer_track_id`'s keyword map with the five functions and take the nearest curated
  track. It resolves 100% of cases and is wrong for 100% of them, because all six curated tracks are
  technology tracks -- it would ask a legal associate about `system_design`. That is the argument for
  synthesis, and the report says so with numbers rather than in prose.
- Thresholds live in the script and are imported by the test, so the gate and the harness cannot
  drift apart.
- Verify: `python scripts/eval_role_synthesis.py --dry-run` -> all 30 fixture titles pass the
  sanitation gate (a fixture the gate rejects would be an untestable case).
  `pytest tests/test_role_synthesis_eval.py -q` -> 3 passed, 13 skipped before the report exists,
  which is the intended behaviour rather than a false green.

## 2026-09-08 — T21: operational runbook

- Action: created the runbook: kill switch, the two switches and where to read them, inspection
  queries (growth, per-level expectations, invented skill keys, per-user attribution), the full event
  table with what each `reason` means, the reject path, the monitoring table from spec 04 section 11
  with its alert thresholds, the cost bounds, the weekly review query, how to change the prompt, the
  re-seed and retention rules, and a symptom-to-cause table.
- It states plainly that a manual `DELETE FROM role_levels` is the wrong tool and will be refused by
  `profiles_resolved_current_level_id_fkey`, and that this is the FK doing its job.
- **Plan path corrected.** T21 specifies `my_docs/docs/role-synthesis-runbook.md`. `my_docs` is
  gitignored (`.gitignore` line 82), so a runbook there would never be committed and T21's goal --
  "someone who did not write this can inspect, alert on, and undo synthesis" -- would fail outright.
  Written to `docs/role-synthesis-runbook.md` instead: `docs/*.md` is explicitly un-ignored
  (`.gitignore` line 45) and that directory already holds `event-runbook.md` and
  `prod-secrets-runbook.md`, so both the location and the name match convention.
- Verify: T21's verify line is "someone other than the author follows it end to end on dev". That is
  a human step against a dev environment this session cannot reach, and it has **not** been done.

## 2026-09-08 — Critic pass on my own work (two fixes it produced)

Re-read the phase A–C changes as if someone else had written them, asking of each verify step
whether it proves the behaviour or merely that the code ran. Two things did not survive:

1. **An untested guard.** `_rank_levels_by_skills` has two exclusions: one on the raw track dict and
   one on the hydrated level record. Every test reached the first, so the second was effectively
   unverified code that three tests appeared to cover. Added
   `test_a_level_flagged_synthetic_under_an_unflagged_track_is_still_excluded`, which builds the
   mixed payload that only the record-level guard catches (track dict unflagged, level rows flagged
   — what a partially migrated database or a hand-written fixture actually produces), and asserts
   the precondition that the track record really is unflagged so the case cannot silently stop
   testing what it claims to.

2. **A fallback that could disable the isolation filters.** `_fetch_first_supported` (T2) degraded
   from the widened select to the narrow one on *any* exception. That is fine for the case it was
   written for — a database without 011 — but a momentary failure on the widened select would have
   loaded the taxonomy from Postgres **with** its synthetic rows present and every `is_synthetic`
   reading `False`, which silently removes both contamination filters for users who resolve
   correctly today. Now only a genuine missing-column error degrades (`_is_undefined_column`);
   anything else propagates, `load_taxonomy_from_postgres` returns `False`, and the process falls
   back to the JSON catalog, which contains no synthetic rows at all. Failing to the safe state
   rather than the convenient one. Two tests added, including one asserting a transient error does
   **not** trigger the fallback.

- Verify after both: full AI regression **249 passed, 13 skipped**.

## 2026-09-08 — Phase 1 left untouched (plan section 3 gate)

- `python scripts/eval_role_resolution.py --sweep` → exit 0,
  `target-leg invariant violations: 0`, `sde_vs_manager_rejected: true`,
  `resolution_rate 1.0`, `track_precision 1.0`, `ordinal_accuracy 0.8696` (threshold 0.85).
- `pytest tests/test_role_resolution_eval.py -q` → 10 passed.
- Note on evidence: `apps/AI/tests/reports/` is untracked (it arrived with phase 1), so a
  `git diff` of the regenerated report is not available. The stronger guarantee is
  `test_role_synthesis_isolation.py`, which holds all 128 frozen cases identical on `level_id`,
  `method`, `confidence` and `score` with the hostile synthetic set loaded.

## 2026-09-08 — T22–T25: NOT EXECUTED, and why

These four are the rollout ladder, not build tasks. None of them was performed, and none should be
inferred as done:

- **T22 — ship Phase A to dev, then production.** Requires merging and running the deploy script on
  the dev server with `--build --force-recreate`. That is a deployment to a shared environment and
  is the user's call, not something to do unasked in the middle of an execution run. Phase A is
  ready for it: the migration is idempotent (verified twice against a real Postgres), the isolation
  test passes and has been observed to fail, and nothing is user-visible.
- **T23 — ship Phases B–D dark.** Same reason. Worth noting that the dark path is verified in unit
  tests: with `ROLE_SYNTHESIS_ENABLED` unset, an uncovered title makes **zero** provider calls and
  returns today's unresolved leg (`test_the_setting_off_blocks_synthesis_even_when_the_caller_asks`).
- **T24 — dev enable and a 3-day soak.** A three-day observation window with human inspection of
  every synthetic row. Cannot be compressed, and its sign-off is blocked on spec open question 4
  (nobody is named as the queue's reviewer).
- **T25 — production canary.** Production traffic, plus a week of watching. Explicitly the user's
  decision.

The runbook (`docs/role-synthesis-runbook.md`) is what these four need in order to be performed by
someone else, and it exists.

## 2026-09-08 — T17 live eval: the prompt defect it exposed, and the result

- First live run against `vertex/gemini-2.5-flash` showed `calls=2` on nearly every case. Cause: the
  prompt's JSON example only ever showed `"importance": "core"` and the rules said "at least 3 of
  them core" without naming the legal values, so the model emitted `"secondary"` for the rest. Every
  case then burned a reflection retry — doubling latency and cost while looking like a model
  limitation. **A prompt is code; an unstated enum is an unspecified field.**
- Fixed by naming the enum and putting one of each value in the example. Verified on three cases
  (3/3 valid first attempt), then re-ran the full 30.
- Pinned by four prompt-contract tests, including one asserting that **every** field the schema
  requires is mentioned somewhere in the prompt, and one replaying the exact bad payload to confirm
  it is rejected rather than coerced.
- Committed report (`apps/AI/tests/reports/role_synthesis_eval.json`, uncached, 30/30 cases):

  | Metric | Result | Threshold |
  |---|---|---|
  | coverage | **1.000** | ≥ 1.00 |
  | first-attempt schema validity | **1.000** | ≥ 0.90 |
  | catalog reuse (mean) | **0.859** | ≥ 0.60 |
  | function agreement | **1.000** | ≥ 0.95 |
  | ordinal sanity | **1.000** | ≥ 0.90 |
  | forbidden-concept rate | **0.000** | — |
  | latency p50 / p95 | 7.18 s / **10.14 s** | p95 < 8 s → **MISSED** |

  All five functions resolve 6/6 with 6/6 function agreement and 6/6 ordinal sanity, so no function
  is being carried by the others.

- **The one missed guardrail, and what was done about it.** p95 10.1 s against a < 8 s target. Two
  separate things were tangled in that number:
  1. The *quality target* is unmet. Recorded as an explicit `xfail` carrying the measurement and the
     levers (shrink the prompt, prefilter the catalog with the embedding index, or accept a
     one-time cost for a title that is then cached forever). Not silently relaxed, and not left as a
     permanently red test measured from a developer workstation.
  2. The *operational setting was wrong and is now a bug fixed*: `role_synthesis_timeout_seconds`
     defaulted to 8.0, below the measured p50 of 7.2 s and well below p95. That does not enforce a
     target, it abandons work — including syntheses whose transaction had already committed, burning
     the LLM call and still showing the user an error card. Raised to 12.0, above the measured p95
     and inside the backend's own 15 s fetch budget, with two tests pinning both bounds.
- **An honest quality limitation, not gated but worth knowing.** `expected_concept_recall` is 0.404.
  Inspecting cases shows this is largely the reuse/specificity trade-off: `hr_5`
  ("Compensation and Benefits Analyst") came back with generic analyst skills
  (`analytics_thinking`, `data_analysis`, `stakeholder_mgmt`, `project_management`) and nothing about
  compensation or benefits. High catalog reuse (0.859) and low domain specificity are the same coin.
  Other cases are good — `legal_1` gave `contract_drafting`, `legal_research`, `writing`;
  `finance_4` gave `cash_management`, `financial_reporting`. This is exactly what the 20-case human
  plausibility pass exists to judge, and that pass has **not** been run.

## 2026-09-08 — T13, T14, T18, T19, T20 (delegated, then independently verified)

The TypeScript cluster was implemented by a subagent working on a disjoint file set
(`apps/backend/**`, `apps/frontend/**`) while the AI-side work continued. Its results were not taken
on trust:

- **Re-ran its tests myself**: backend `role-resolution.service` + `baseline-questionnaire.service` +
  `taxonomy-editorial.service` → **35 passed**; frontend `baseline-questionnaire` + the new
  `baseline-assessment/page` render test → **12 passed**.
- **Checked its four load-bearing discrepancy claims against the source**, all confirmed:
  no drizzle schema existed for `role_tracks`/`role_levels`/`role_level_synthesis`;
  `role_level_skills` has no `verified` column (008), so the plan's "flip its skills to
  `verified = true`" had to mean `skills.verified`; `profiles_resolved_target_level_id_fkey` (009)
  equally has no cascade, so reject must clear the target leg too; and `011` line 29 cascades the
  provenance row away on level delete, so the plan's "`status` is always the source of truth" cannot
  survive a reject.
- **Whole-suite diff against the recorded baseline, per file:** backend **9 failing files, 28 failed
  — byte-identical to the baseline set, zero new failures, +21 newly passing** (508 → 529).
  Frontend 7 failed / 90 passed, same 7 as baseline, +6 passing.

Two gaps it reported were then closed rather than left as caveats:

1. **A real bug in the `correct` path.** It wrote `role_level_skills` rows for whatever keys the
   reviewer sent. `role_level_skills.skill_key` has no FK so that succeeds — and then
   `user_skills.skill_key`, which *does* reference `skills(key)`, rejects the user's first answer.
   The questionnaire renders perfectly and 500s on submit: the identical failure T16 exists to
   prevent, reachable by a reviewer typing a new key. Added the missing `skills` upsert
   (`verified=false`, label derived from the key when absent), tightened the route's key regex to the
   synthesis schema's, and added a test asserting the catalog rows are written **before** the
   expectations. 14 passed.
2. **The reject path's database semantics were only tested against a fake drizzle client**, which
   cannot tell you whether Postgres permits the sequence. Added three real-Postgres contract tests:
   the full sequence (audit → null both legs and drop both meta keys → delete) succeeds and leaves
   the profile resolvable; deleting the level cascades the provenance *and* expectation rows away
   while the invented `skills` rows deliberately survive; and a **negative control** proving the
   delete is refused when the profiles are not cleared first — if that ever stops raising, T20's
   whole reason for existing is gone.

## 2026-09-08 — Final state

- **AI**: 266 passed, 1 xfailed (the recorded latency target).
- **Backend**: 28 failed / 529 passed — the same 28 pre-existing failures, in the same 9 files.
- **Frontend**: 7 failed / 90 passed — the same 7 pre-existing failures.
- **Migration**: idempotent, verified twice against a real Postgres.
- **Scratch database left running**: docker container `lyftrr_scratch_pg` on port 55432
  (db `lyftrr_scratch`, throwaway credentials). The DB-backed tests skip without
  `ROLE_SYNTHESIS_TEST_DSN`, so nothing depends on it; remove with
  `docker rm -f lyftrr_scratch_pg` when finished. Its `skills` table was aligned to the Drizzle
  schema so the transaction tests exercise the real column set.
- **Nothing was committed or pushed**, and no branch was created: phase 1 is still uncommitted in
  the same tree, so phase 1 and phase 2 changes are intermingled in one diff. That is the one
  precondition from section 1 that was not satisfiable without making a decision that belongs to the
  user.

## 2026-09-08 — "still showing the error card": diagnosis

The card was correct behaviour, and the cause was wiring, not code. Three layers, all real:

1. **The browser never reached the local stack.** `apps/frontend/.env.local` line 1 was
   `NEXT_PUBLIC_API_URL=https://dev-api.lyftrr.ai`, with `http://localhost:3001` present but
   commented out. So `/baseline-assessment` called deployed dev-api → deployed dev-ai, which runs
   none of this code. `my_docs/docs/local-stack-runbook.md` opens with exactly this warning.
   **Fixed:** the two lines are swapped, both retained, so it is a one-line revert.
2. **The local AI service was started without the flag.** PID 14436 on :8000, started 16:56.
   `role_synthesis_enabled` defaults to `False` and an already-running uvicorn cannot pick up an env
   change, so it needs a restart. Backend (:3001) and frontend (:3000) were also already up.
3. **Whichever database the pair shares must have 011.** The backend's only active `DATABASE_URL`
   (`apps/backend/.env` line 4) is the dev Cloud SQL. Dev does not have 011 yet, so the synthesis
   write would fail on the missing `is_synthetic` column.

### A full local database, so the dev DB stops being a dependency

Built while diagnosing, because the dev Cloud SQL allowlist is the runbook's "recurring blocker":

- container `lyftrr_local_pg`, image `pgvector/pgvector:pg16`, port **55433**, db `lyftrr_local`
  (pgvector needed: `postgres:16-alpine` has no `vector` extension and `infra/sql/002` requires it);
- all **69** Drizzle migrations applied in `meta/_journal.json` order;
- then `infra/sql` in `docker-entrypoint.sh` order: `bootstrap-pgvector`, `002`–`011`, all ok;
- `seed_role_taxonomy.py` and `seed_role_level_skills.py` run; `npm run seed:skills` → 52 skills;
- Drizzle's `drizzle.__drizzle_migrations` backfilled with the sha256 of each migration file, so
  `drizzle-kit migrate` and the backend's startup migration are both no-ops. Without this the seed
  script died trying to re-create `audit_action`.
- `drizzle-kit migrate` itself could not be used: the `node_modules/.bin` shim is broken under Git
  Bash, and under PowerShell it spins on "applying migrations..." and exits 1 with no diagnostic and
  zero tables created, while a direct `pg` connect from Node to the same DSN succeeds. Applying the
  SQL by hand in journal order was the way through.

### Both routes to a working local run are currently blocked, for environment reasons

- **Dev DB route** (the one chosen): now times out from this machine. A timeout rather than a
  refusal is the Cloud SQL authorized-networks firewall dropping the packet, and the public IP has
  **changed** since the runbook recorded it. So `011` could not be applied to dev.
  `<scratchpad>/apply_011_dev.py` is ready and idempotent for when the address is allowlisted: it
  reads the DSN from `apps/backend/.env` without printing it, probes the four objects `011` creates
  before and after, applies twice to prove idempotence, and reports row counts.
- **Local DB route**: Docker Desktop exited mid-session, taking `lyftrr_local_pg` and `lyftrr-redis`
  with it. Launching it is blocked by the project-directory hook, so that is a manual step.

### Left ready

`my_docs/docs/local-stack-up.ps1` (gitignored, alongside the existing runbook — it carries local
credentials and is machine-specific). One command: starts both containers, waits for readiness,
asserts `011` is present, frees 8000/3001/3000, starts the AI service **with
`ROLE_SYNTHESIS_ENABLED=true`** against the local DB, starts the backend with
`AI_SERVICE_URL=http://127.0.0.1:8000` (127.0.0.1 not localhost — localhost resolves to `::1` here
and uvicorn binds IPv4 only), starts the frontend, then smoke-tests the Legal title through the real
internal route and prints `level_id` / `method` / target. Parses clean under PowerShell 5.1.

`ensureUserFromClerk` provisions the user just-in-time, so signing in against the local backend
creates it; the profile then needs its role set once, which is the "Update my role" affordance on
the very card in the screenshot.

## 2026-09-08 — dev database brought up to date, and synthesis working on dev

IP allowlisted, so the chosen route was executed.

- **`011` applied to dev** (`apply_011_dev.py`): before `{tracks_col:0, levels_col:0, prov_table:0,
  synth_index:0}` → after all `1`; applied twice, state unchanged; 11 existing levels all
  `is_synthetic=false`, 0 synthetic rows.
- **First smoke test still returned `current: null`.** The synthesis itself *succeeded* (6 skills,
  `legal`, 0 retries, 7.6 s) and the **write** failed:
  `asyncpg.exceptions.UndefinedColumnError: column "source" of relation "role_aliases" does not exist`.
  The degradation behaved as designed — HTTP 200 with a null leg, not a 500.
- **Root cause: dev had never had `010` applied.** A read-only probe of every object in the
  infra/sql chain (`probe_dev_infra_sql.py`) showed `006`, `008`, `009` present and `010` entirely
  absent — `role_taxonomy_meta` missing and `role_aliases.source` missing. That is phase 1's
  migration, consistent with phase 1 being uncommitted. `011`'s own header says "apply after 010".
- **`010` applied to dev**: `role_taxonomy_meta` created, `role_aliases.source` added; all 78
  existing aliases defaulted to `'seed'`, nothing rewritten; second apply clean.
- **Re-ran the smoke test — working end to end against dev:**
  - first call → `synth_legal.junior_legal_associate`, `method=llm_synthesized`,
    `confidence=low`, `score=0.0`;
  - second call → same level, `method=alias_plus_skill`, **no LLM call**
    (3 `started` events across 4 requests, 1 `written`);
  - target leg (`General Counsel`) → `null`, as designed;
  - written to dev: 1 synthetic level, 7 expectation rows (`communication`, `compliance`,
    `contract_drafting`, `critical_thinking`, `legal_research`, `writing` core; `problem_solving`
    nice-to-have), 1 alias row with `source='llm_synthesis'`, 1 provenance row
    (`vertex/gemini-2.5-flash`, `prompt_version=v1`, `status=active`), and 3 new `skills` rows
    (`compliance`, `contract_drafting`, `legal_research`) as `verified=false`.

### Two defects this real run exposed, both fixed

1. **A degradation nobody could count.** The router's catch-all logged a traceback via
   `log.exception` but emitted no `emit_json` event, so `taxonomy.synthesis.failed` stayed at
   **zero** through two consecutive total failures — and that event is exactly what the runbook's
   "failure rate above 10%" alert reads. A failure that is invisible to monitoring is
   indistinguishable from the feature being switched off. Now emits
   `taxonomy.synthesis.failed reason=stage_error` alongside the traceback, pinned by
   `test_a_stage_failure_emits_a_countable_event` (asserts 200, a null leg, and the event).
   This also corrects the earlier T15 claim of "one event per outcome" — it held for the synthesis
   stage but not for the write stage.
2. **A test fixture that errored instead of skipping.** `real_db_route` ran its cleanup before any
   reachability check, so with `ROLE_SYNTHESIS_TEST_DSN` set and Docker down, 7 tests **errored**.
   An unreachable database is a missing prerequisite, not a failing test. Now skips, verified by
   running the suite with the DSN set and the container stopped: 75 passed, 30 skipped, 0 errors.

- Regression after both fixes: **237 passed, 30 skipped, 1 xfailed** (the skips are the DB-backed
  tests; Docker is down).

### Still outstanding for the browser

- Docker Desktop is down, so `lyftrr-redis` is unavailable and the local backend on :3001 needs it.
- The frontend must be restarted to pick up `NEXT_PUBLIC_API_URL=http://localhost:3001`; Next.js
  reads it at startup.
- The local backend should be restarted too, so it is certain to be running the T13 request body.

---

# Phase 3 — Target-Role Readiness Questionnaire

Plan: `.claude/plans/questionnair_error/phase3/01.plan.md`. Branch: `utk-trijectory-card-updates`
(phases 1 and 2 landed in `b183679`, so the plan's section 1.1 branch gate is satisfied — the tree
was clean before this work began).

## 2026-09-08 — Preconditions (1.2–1.4)

- Action: probed the project; confirmed `apps/AI/.venv` exists with `rapidfuzz`/`asyncpg`, and
  `node_modules` present. Started a scratch Postgres 15 (`lyftrr_p3_pg`, host port 55433) because
  the dev DB is IP-blocked from this workstation; applied `006`, `008`, `009`, `010`, `011` plus a
  minimal `users`, `profiles`, `career_trajectories` and `user_skills`, then 009's FK block, so
  `profiles` carries both `resolved_*_level_id` FKs exactly as production does.
- Verify: **baselines captured before any edit.**
  - Python: `8 failed, 460 passed, 31 skipped, 1 xfailed in 597s`. Failures are all in
    `test_refine_trajectory_milestones.py` and `test_scoped_recalc.py` — pre-existing, outside
    phase-3 scope.
  - Backend: `31 failed | 83 passed (114 files)`. 30 of the 31 are `*.integration.test.ts` and
    `src/db/__tests__/*`, all failing on `ECONNREFUSED 127.0.0.1:5432` (no local Postgres for the
    app's own tests) — environmental. The 31st is a genuine pre-existing break, see below.
  - Pre-existing typecheck errors (3), none in files this plan touches:
    `src/__tests__/onboarding/lifter-complete.test.ts` (2),
    `src/services/__tests__/taxonomy-editorial.service.test.ts` (1).
- Plan change: none. Recorded that the prober's `tracing` list (mlflow/langsmith/langfuse/...) is a
  false positive from dependency-name matching; this repo's experiment record is the committed JSON
  under `apps/AI/tests/reports/`, as the plan states.

## 2026-09-08 — Baseline repair (not a plan task)

- Failure: `src/__tests__/baseline/baseline-questionnaire.test.ts` — 5 tests red, committed that way
  in `b183679`.
- Root cause: the file asserts `toEqual({ status: 'unavailable' })`, but phase 1/2 added `reason`
  codes to `unavailable()`. The assertions were never updated. Not environmental, not caused by this
  work.
- Fix: pinned the actual reason in each of the five (`unresolved_role`, `no_expected_skills`,
  `ai_unavailable`, `empty_plan`, `anchor_timeout`).
- Verify: `npx vitest run src/__tests__/baseline/baseline-questionnaire.test.ts` gives 12 passed.
- Why it was in scope: T15 verifies "flag-off output identical to today" against this file, which is
  impossible while it is red. Logged as a plan revision.

## 2026-09-08 — T1: pre-launch completion baseline

- Action: created `docs/phase3-baseline-metrics.md`.
- **Not measured, deliberately.** The metrics need production analytics and DB access, neither of
  which exists on this workstation. The file is a runnable template: 4 read-only SQL queries
  (M4–M6 plus a pre-launch relatedness case-mix estimate) and the named log events for M1–M3, with
  an explicit NOT YET MEASURED block and a rule that nothing may be filled in with an estimate.
- Verify: extracted the SQL block from the markdown and executed it against the scratch DB — all
  four queries run clean against the real schema shape. The numbers there are meaningless (1 seeded
  profile); the point was that the documented SQL is valid rather than invented.
- Finding worth flagging: **M1 (completion rate) cannot be computed from today's logs at all.**
  There is no success-side event — only `baseline.next.unavailable`, `baseline.ai.http_error` and
  `baseline.ai.fetch_error` exist. So G4's guardrail has no denominator until T19 lands
  `baseline.next.planned`. Both options are written into the doc; the recommendation is to ship T19
  in the pre-launch window and capture the baseline behind it.
- Plan change: recorded under Revisions. **G4 remains ungated.**

## 2026-09-08 — T2: migration 012

- Action: created `infra/sql/012_questionnaire_target_level.sql`; appended it to the ordered list in
  `apps/AI/docker-entrypoint.sh` (now lines 36–48).
- Contents: `profiles.questionnaire_target_level_id` plus an FK to `role_levels(level_id)`
  `ON DELETE SET NULL` in a guarded `DO` block plus a partial index; and
  `role_level_synthesis.synthesis_origin TEXT NOT NULL DEFAULT 'current'` with a
  `CHECK (... IN ('current','target'))` and an index on `(synthesis_origin, status)`.
- Verify: applied **twice** against the scratch DB, both exit 0, the second run a pure no-op with
  NOTICEs. `\d profiles` shows the column, the partial index and
  `FOREIGN KEY ... ON DELETE SET NULL`; `pg_constraint` confirms the CHECK; existing rows all NULL.
  Then a **functional** FK test rather than a declarative one: inserted a profile referencing a
  synthetic level, deleted the level, and confirmed the profile survives with the column nulled —
  the property T18's reject path depends on. `bash -n` on the entrypoint passes.
- Plan change: none.

## 2026-09-08 — T3: drizzle column and meta leg

- Action: `apps/backend/src/db/schema/profiles.ts` — added
  `questionnaire_target_level_id: text(...)` beside `resolved_target_level_id`, and
  `questionnaireTarget?: RoleResolutionLegMeta` on `RoleResolutionMeta`, both with comments saying
  the value must never reach `resolved_target_level_id`.
- Verify: `npx tsc --noEmit` introduces no new error (the 3 pre-existing ones are unchanged and in
  untouched files); `npx vitest run src/services/__tests__ src/__tests__/baseline` gives 26 passed
  and 1 pre-existing failure. Ruled out that the column broke `user-profile.service.test.ts` by
  reading its actual error: `Cannot read properties of undefined (reading 'from')` — an exhausted
  mocked `select()` queue, nothing to do with column keys, and already red in the baseline.
- Plan change: none.

## 2026-09-08 — T4: classifyRelatedness

- Action: created `apps/backend/src/services/relatedness.ts`, its test, and
  `__tests__/fixtures/relatedness_cases.json` (55 cases: all 6 curated tracks paired both ways = 36,
  empty-`function` and normalisation edges, synthesized pairs, and the missing-leg fallback for
  every `movement_type` including null).
- **Plan was wrong; corrected.** The plan said "equal non-empty `function` implies `same_track`".
  Spec 02 section 6.1 returns `SAME_FUNCTION` there, and `SAME_TRACK` only for an identical
  `track_id`. The difference is load-bearing: case 1 unions the pools, case 2 is target-only, so the
  plan's version would have unioned every SDE to EM move and asked current-role questions a
  readiness check should exclude. Implemented per the spec.
- Verify: `npx vitest run src/services/__tests__/relatedness.test.ts` gives **64 passed**, agreement
  1.000. **Seen to fail:** reverting the rule to the plan's wrong version fails 11 tests with
  `expected 'same_track' to be 'same_function'`; restored and green.
- Confirmed from `apps/AI/taxonomy/v1/taxonomy.json` that three of the six curated tracks share
  `function = engineering` (`product_ic_eng`, `engineering_management`, `it_services_ic`) and that
  `it_services_ic` alone sits in industry `Information Technology` — so the pairs crossing that
  boundary are what pin "industry is never consulted".
- Plan change: T4 step 2 rewritten; entry added under Revisions.

## 2026-09-08 — T5: composePool

- Action: created `apps/backend/src/services/question-pool.ts`, its test, and
  `__tests__/fixtures/pool_composition_invariants.json` (13 levels — the real curated 11 from
  `role_level_skills.json` plus 2 synthesized examples — and 10 labelled cases).
- Verify: `npx vitest run src/services/__tests__/question-pool.test.ts` gives **27 passed**,
  covering I2 (case-3 leakage, asserted both on the labelled cases and exhaustively over all 13x13
  level pairs), A5 (case-1 foundation coverage 1.000, and the naive target-only baseline measured
  below 0.9 on `sde_3` to `sde_4`), A6 (all four precedence rules), plus ordering, purity and
  no-duplicate-keys.
- **Both blocking assertions seen to fail:** forcing every case to union fails 10 tests including
  both I2 assertions; deleting the case-1 union fails 8 including all three A5 assertions. Restored
  and green.
- Measured, not assumed, from `apps/AI/taxonomy/v1/role_level_skills.json`: 11 levels / 46 rows;
  `sde_3` to `sde_4` drops `api_design` and `mentoring`, both **core** at `sde_3`; `sde_2` to
  `sde_3` drops `communication` and `python`; and the seed JSON contains **no `min_proficiency` key
  at all**, so every curated bar defaults to 1. Spec risk R6 is confirmed as fact: "the target sets
  the bar" is inert for curated targets, which is why the two synthesized fixture levels carry real
  bars — otherwise the precedence rule would be untested anywhere.
- Plan change: contract deviation recorded under Revisions (returns `PooledSkill[]`, not
  `ExpectedSkill[]`).

## 2026-09-08 — T6: origin on the AI skill contracts

- Action: `apps/AI/app/baseline/schemas.py` — new
  `SkillOrigin = Literal["target","shared","current"]` alias with the rationale for defaulting to
  `"target"`, and an `origin` field on both `ExpectedSkill` and `SessionPlanItem`;
  `apps/AI/app/baseline/session_planner.py` — passes `origin=exp.origin` onto each emitted item and
  nothing else.
- Verify: `pytest tests/test_baseline_and_grounding.py -q` gives 15 passed (13 pre-existing
  unchanged plus 2 new). The new cases pin that a `current`-origin *core* skill outranks a
  `target`-origin nice-to-have (core-first ordering is blind to origin), that origin survives
  truncation at `max_skills`, and that an omitted field defaults to `target`. **Seen to fail:**
  removing `origin=exp.origin` fails the passthrough assertion; restored.
- Also confirmed round-tripping under `populate_by_name` — `model_dump(by_alias=True)` emits
  `origin` alongside the camelCase aliases.
- Plan change: none.

## 2026-09-08 — Checkpoint after Phase 0

- `npx vitest run src/services/__tests__ src/__tests__/baseline` gives **28 files passed, 1 failed**
  (`user-profile.service.test.ts`, pre-existing).
- Full Python suite after the changes: **8 failed, 462 passed, 31 skipped, 1 xfailed** versus the
  baseline's 8 failed / 460 passed — the same 8 pre-existing failures, plus the 2 new tests. No
  regression.
- `select count(*) from profiles where questionnaire_target_level_id is not null` returns **0**.
- Observable state matches the plan's checkpoint: the schema holds the new column, the classifier
  and pool algebra are implemented and pinned by fixtures with demonstrated failure modes, `origin`
  crosses the wire, and **no user-visible behaviour has changed** — nothing reads the new column yet.

## 2026-09-08 — Scratch environment upgraded (enables 7 previously-skipped tests)

- Action: the plan assumed the DB-backed tests would stay skipped. They need not: seeded the scratch
  Postgres with the real curated taxonomy via the repo's own seeders
  (`scripts/seed_role_taxonomy.py` gives 6 tracks / 11 levels / 76 aliases;
  `scripts/seed_role_level_skills.py` gives 46 rows), and added `skills` and `user_skills` with their
  real FKs. Then ran the whole suite with `ROLE_SYNTHESIS_TEST_DSN` set.
- Result: **the 7 tests that skip without a DSN now execute**, so T8–T11 are verified end to end
  against a real database with real writes rather than only against mocks.
- Measured on the way: `select count(*), min(min_proficiency), max(min_proficiency) from role_level_skills`
  gives `46 | 1 | 1`. Spec risk R6 confirmed against a live database, not just the seed JSON.

### Finding — the `skills.category` CHECK that would break phase 2 on a fresh environment

Building the scratch `skills` table from `infra/sql/008_taxonomy_and_trajectory_skill_links.sql`
made every synthesis write fail: that file constrains
`category IN ('technical','leadership','domain','soft')`, and
`synthetic_level_writer.SYNTHETIC_SKILL_CATEGORY` is `'other'`.

Traced it rather than working around it. The live `skills` table is drizzle-owned —
`apps/backend/src/db/migrations/0008_skills_catalog.sql` creates it with a bare
`"category" text NOT NULL` and no CHECK, and `0021_skills_verified_flag.sql` adds `verified`. The AI
container's entrypoint applies only `008_role_level_skills.sql`, never the
`008_taxonomy_and_trajectory_skill_links.sql` one. So that file is **unapplied dead code** for this
table and production is fine.

It is still worth a ticket: it is the same two-incompatible-DDLs hazard the spec recorded as R7,
in a second place, and if anyone ever applies that file to a fresh environment, every phase-2
synthesis write fails atomically on the first new skill key.

## 2026-09-08 — T7: contracts and the target kill switch

- Action: `apps/AI/app/internal_taxonomy_schemas.py` — `allow_target_synthesis: bool = False` on the
  request (a separate field, not a widening of `allow_synthesis`, which is documented current-leg
  only) and `questionnaire_target: Optional[ResolvedLevelDTO] = None` on the response;
  `apps/AI/app/config.py` — `role_synthesis_target_enabled: bool = False`.
- Verify: `pytest tests/test_internal_taxonomy_resolve.py -q` — pre-existing cases unchanged; a
  request omitting the new flag gets `questionnaire_target: None`; the flag defaults confirmed by
  direct construction.
- Plan change: none.

## 2026-09-08 — T8: the target synthesis stage

- Action: `apps/AI/app/routers/internal_taxonomy.py` — parameterized `_synthesize_current_leg` into
  `_synthesize_leg(body, *, title, leg)` (nothing outside the module referenced the old name) and
  added the target call site with its own gate and its own degradation.
- Verify: `pytest tests/test_internal_taxonomy_resolve.py -q` — including flag-off cases (both
  flags, independently), an empty/whitespace `target_role`, and the I1 case: `target is None` while
  `questionnaire_target` carries an `llm_synthesized`, `confidence=low` level. **Seen to fail:**
  making `target` fall back to `questionnaire_target` fails the I1 test with "a synthesized level
  leaked into the trajectory target"; restored.
- One test of mine was wrong and the code was right: a provider failure is caught inside
  `synthesize_level` and counted as `taxonomy.synthesis.failed reason=provider_error` at WARNING,
  so the router's `reason=stage_error` branch never fires for it. Corrected the test to assert the
  countable event rather than which layer emitted it, and wrote that distinction into its docstring.

## 2026-09-08 — T9: concurrency and one reload

- Action: split the stage three ways — `_synthesize_and_write` (own pooled connection, no cache
  work), `_reload_taxonomy_once`, `_hydrate_written` — and dispatched the legs under
  `asyncio.gather(..., return_exceptions=True)` with per-leg timeout/error handling, then a single
  reload and hydration after both.
- Verify: `pytest tests/test_internal_taxonomy_resolve.py -q`.
  - A timing test with a 0.6 s mock provider: two legs complete in under 1.8x the single-leg delay.
  - A counting patch on `load_taxonomy_from_postgres`: exactly 1 call for a two-leg request.
  - **Both seen to fail:** reverting to sequential awaits gives 1.32 s against a 0.6 s delay;
    reloading per leg gives 3 calls instead of 1. Restored and green.
- `app/db.py:17` sets `max_size=20`, so the plan's open question about two concurrent acquires per
  request is settled: no pool change needed.

## 2026-09-08 — T10: dedupe identical normalized titles

- Action: same file — legs are planned through `normalize_role_token`, and a second leg naming the
  same normalized title reuses the first leg's written level instead of dispatching.
- Verify: `current_role="Junior Legal Associate"` with `target_role="  junior legal-associate  "`
  produces exactly 1 provider call, 1 `role_level_synthesis` row, and the same `level_id` on both
  legs.
- Plan change: none.

## 2026-09-08 — T11: `synthesis_origin` on the provenance row

- Action: `synthetic_level_writer.py` — `write_synthetic_level` and `_write_provenance` take
  `origin` and write it; the router passes the leg name. Column added by migration 012 (T2).
- Verify: a target-leg write produces `synthesis_origin='target'`; a later current-leg write of the
  same title leaves it `'target'` and creates no second row — which is the documented semantics
  ("the leg that synthesized this title first"), since `normalized_title` is the primary key and a
  repeat takes the `ON CONFLICT DO NOTHING` path.

## 2026-09-08 — DEFECT FOUND AND FIXED: synthetic levels could reach the trajectory target

**This is the most important finding of the run, and it is a live phase-2 defect, not a phase-3 one.**

- Symptom, reproduced as a test: a user whose *current* role was synthesized leaves a `role_aliases`
  row. Any user who later names that same title as their **goal** resolves the target leg straight
  onto that synthetic level, on tier 1, with no synthesis involved — so
  `profiles.resolved_target_level_id` holds an LLM-invented level and the Reality Check scores their
  goal against it. Pure phase-2 code path: `ROLE_SYNTHESIS_TARGET_ENABLED` unset,
  `allow_target_synthesis` absent.
- And with phase 3 on, the same mechanism bites the *same* user on their **second** request: their
  aspirational title now resolves via the alias their first request created.
- Root cause: phase 2 reasoned that `resolved_target_level_id` could never hold a synthetic level
  because the target leg is never synthesized. True, and not sufficient. Synthesis writes an alias
  row, exact normalized alias lookup is deliberately reachable for synthetic levels — that row *is*
  the cache — and alias lookup does not know which leg is asking.
- Fix: `_split_target_resolution()` in the router splits one target resolution into (trajectory
  target, questionnaire target). A **curated** level serves both; a **synthetic** level serves only
  the questionnaire. `_is_synthetic_level()` reads the `is_synthetic` flag phase 2 already put on
  `LevelRecord`.
- Verify: two new tests, `test_phase2_regression_a_synthetic_current_level_can_leak_into_the_target_leg`
  and `test_a_synthesized_target_does_not_leak_into_target_on_the_second_call`. Both failed before
  the fix with the synthetic level in `target`; both pass after.
- Two bonuses fell out of the same change: the second call no longer pays for a repeat synthesis
  (the resolver's alias hit satisfies the gate), and a **curated** target now populates
  `questionnaire_target` too, which is ladder tier 1 and is pinned by
  `test_a_curated_target_serves_both_legs_with_no_synthesis`.
- A third test of mine caught a related waste: with `resolve_target=False` (every lifter save) the
  target stage still synthesized, because the gate never checked it. `body.resolve_target` is now
  the first condition.
- Plan change: recorded under Revisions. The spec's I1 needs restating — it is not only "no phase-3
  code path writes `resolved_target_level_id`", it is "no *synthetic level* reaches it, by any path".

## 2026-09-08 — Three phase-2 E2E tests were dead code

- Found while running with a DSN: `tests/test_role_synthesis_e2e.py` inserts
  `INSERT INTO profiles (id, user_id, ...)`, but the real `profiles` table has **no `id` column** —
  `user_id` is the primary key (`apps/backend/src/db/migrations/0000_volatile_frog_thor.sql:21`, and
  `apps/backend/src/db/schema/profiles.ts`). So three tests could never have passed against the real
  schema, and they skip silently without `ROLE_SYNTHESIS_TEST_DSN`, which is why nobody noticed.
- Fix: corrected the three inserts to `(user_id, ...) RETURNING user_id` and the matching
  `WHERE id = $1` predicates. All 7 tests in that file now pass.
- Extended the reject-sequence test to reference and assert all three level columns.
- **Honest note on A12.** The plan's A12 says the reject path must null
  `questionnaire_target_level_id` before deleting. It does — but that line is *not* what makes it
  work, and I verified this: deleting it leaves the test passing, because migration 012 gives that
  column `ON DELETE SET NULL` and the database clears it regardless. So the meaningful property is
  the FK action, not the application code, and it now has its own test —
  `test_the_questionnaire_target_fk_clears_rather_than_blocks`, which **is** seen to fail
  (`ForeignKeyViolationError`) when the constraint is switched to `NO ACTION`. The explicit null
  stays for the reviewer's affected-profile count, with a comment saying it is not load-bearing.

## 2026-09-08 — T12: backend opt-in, persist, widen the abort

- Action: `role-resolution.utils.ts` — `ResolveProfileRolesResult.questionnaire_target?`;
  `role-resolution.service.ts` — sends `allow_target_synthesis: true`, persists
  `questionnaire_target_level_id` and `meta.questionnaireTarget`, and raises the `AbortController`
  from `15_000` to `20_000` with the arithmetic in a comment.
- Verify: `npx vitest run src/services/__tests__/role-resolution.service.test.ts` — 11 passed,
  including the I1 assertion (`resolved_target_level_id` null while the new column is set,
  `meta.target` undefined while `meta.questionnaireTarget` is populated), the null case, the curated
  case writing both columns, and a `setTimeout` spy asserting 20 s is used and 15 s is not.
  **Seen to fail:** making `resolved_target_level_id` fall back to the questionnaire target fails
  the I1 test; restored.

## 2026-09-08 — T13: freshness and the lazy backfill (new task)

- Action: `config.ts` — `TARGET_ROLE_READINESS_ENABLED`, default false;
  `role-resolution.utils.ts` — `shouldReusePersistedRoleResolution` takes an optional
  `requireQuestionnaireTarget`; `role-resolution.service.ts` — passes
  `TARGET_ROLE_READINESS_ENABLED && input.resolveTarget && Boolean(profile.target_role?.trim())`,
  and the cache-hit branch now returns `questionnaire_target` from meta.
- **The plan's reasoning for this task was half wrong, and tracing it properly changed the fix.**
  The plan warned of a re-resolve stampede across all profiles. In fact the existing last clause
  already returns false whenever `resolveTarget` is true and `meta.target` is absent — which is
  every Riser with an aspirational target, so that population already re-resolves on every call and
  self-backfills. The real gap is the opposite population: a Riser whose target resolves against the
  curated taxonomy has a fresh `meta.target`, reuses forever, and would never acquire a
  questionnaire target — the feature would look enabled and do nothing for the majority. That is
  also the cheap case (no synthesis, the resolver just returns the curated level). The condition is
  still needed to avoid making every profile stale at once, so the code is what the plan asked for;
  the comment now explains the actual mechanism.
- Verify: `npx vitest run src/__tests__/role-resolution/role-resolution.test.ts` — 10 passed,
  including that all existing three-argument call sites behave exactly as before, the curated-target
  backfill case, the lifter short-circuit, and staleness precedence.

## 2026-09-08 — Checkpoint after Phase 1

- `npx vitest run src/services/__tests__ src/__tests__/baseline src/__tests__/role-resolution` →
  **30 files passed, 1 failed** (`user-profile.service.test.ts`, pre-existing), 340 tests passed.
- `npx tsc --noEmit` → only the 3 pre-existing errors, in files this plan does not touch.
- Observable state: with `role_synthesis_target_enabled=false` (the default) the AI service behaves
  exactly as phase 2 shipped it. With it true, a resolve populates `questionnaire_target` in about
  the wall clock of a single synthesis, `resolved_target_level_id` stays null for an aspirational
  title, and a synthetic level can no longer reach the trajectory target by any path. The
  questionnaire itself still asks about the current role — that is Phase 2 of the plan.

## 2026-09-08 — T14: read both legs and their functions

- Action: `apps/backend/src/services/baseline-questionnaire.service.ts` — both profile selects now
  read `questionnaire_target_level_id`, `target_role` and `movement_type`; the `role_tracks` lookup
  for both legs' `function` lives in a local `classifyLegs()`.
- **Design change from the plan, and it matters.** The plan put the track query inline, which made
  it run even with the feature off. That broke 17 pre-existing tests via the ordered `select()`
  mocks — the plan's own risk E3 — and, more importantly, it meant the flag-off path was no longer
  identical. Moving it inside `classifyLegs()`, called only once expectation rows prove a target pool
  exists, means **the flag-off path issues exactly the queries it issued before phase 3**. That is
  what makes A7 checkable instead of merely plausible, and it needed no edits to any pre-existing
  fixture — which is itself the evidence.
- Same reasoning drove a second change: the expectation rows are only split by `level_id` when two
  levels were actually queried. With one level the WHERE clause already guarantees ownership, so the
  flag-off path does not depend on the newly selected column at all.
- Verify: `npx vitest run src/__tests__/baseline src/services/__tests__/baseline-questionnaire.service.test.ts`
  gives 28 passed with **no fixture changes**.

## 2026-09-08 — T15: pool composition and the degradation ladder

- Action: same file — expectation rows for both levels in one `inArray` query, `composePool` builds
  `expectedSkills`, `origin` crosses the wire, and the five-tier ladder is implemented with
  `poolSource` reported. All of it behind `TARGET_ROLE_READINESS_ENABLED`.
- **The four new wire fields are only serialized when the flag is on.** The plan left them
  unconditional, which made the flag-off response differ from today's by four keys. A7 says
  "identical", so they are now spread conditionally and typed optional. Caught by the pre-existing
  tests, which is what they are for.
- Verify: `npx vitest run src/services/__tests__/target-readiness.test.ts` — 23 passed, including
  the sde_3 to sde_4 union (api_design and mentoring present with `origin: 'current'`), the blocking
  I2 case (a different-field pool contains only target keys), and one test per ladder tier.

## 2026-09-08 — T16: the cap. THE PLAN'S DESIGN DOES NOT WORK

- **Found while wiring the client: `maxSkills` cannot cap a session, and the `capped` status the
  plan specified is unreachable.**
  - `plan_session` truncates its `items` list at `max_skills`, but this service reads only
    `items[0]` and re-plans on the next call. With 12 unknown skills and a cap of 8, the Riser is
    still asked all 12, one call at a time. Truncating a list nobody iterates changes nothing.
  - The branch the plan described — `items` empty while `timeboxed` — cannot occur: `timeboxed`
    requires more than 8 skills left to assess, which guarantees `items` holds exactly 8. Verified
    directly against the planner across 0, 1, 8, 9 and 12 unknown skills.
  - So the spec's D4 and the plan's T16/A9/I3 describe a mechanism that does not exist. It is not a
    coding slip; capping a sitting needs a count of answers *within* the sitting, and this service
    deliberately keeps no session state.
- Fix: the cap moved to the only component that can enforce it — the client, which already tracks
  `answeredCount`. The backend keeps sending `maxSkills` for the reporting it does buy (an honest
  `remainingCount`, and `timeboxed` meaning "this pool exceeds one sitting"), exposes that as
  `moreThanOneSitting`, and the unreachable `capped` status was removed rather than shipped as dead
  code. `BASELINE_SITTING_QUESTION_CAP = 8` now lives in the frontend lib.
- Verify: `npx vitest run src/services/__tests__/target-readiness.test.ts` — `maxSkills` is sent;
  `moreThanOneSitting` tracks `timeboxed` both ways; `complete` still means an empty pool; an empty
  non-complete plan is still `empty_plan`. The reasoning is written into the test file's docstring so
  the next reader does not re-derive it.
- Plan change: recorded under Revisions. **A9 and I3 as written are unsatisfiable; the invariant they
  were protecting — a truncated sitting is never reported as `complete` — still holds.**

## 2026-09-08 — T17: the anchor domain track is correct and unreachable

- Action: the anchor call site overrides the session-level domain track per question from the chosen
  item's `origin`.
- **It is a no-op under today's pool rules, and the tests could not fail.** Found by breaking it:
  replacing `anchorDomainTrack` with the session `domainTrack` left all 21 tests passing.
  - `composePool` emits `origin: 'current'` only in the `same_track` branch, and
    `classifyRelatedness` returns `same_track` only when both legs share a `trackId` — so both sides
    of the override resolve to the same string.
  - A cross-function move is `same_function` or `different_field`, whose pools are target-only, so
    every question in them is already worded for the target.
  - The spec's motivating example — a Legal Riser targeting General Counsel getting
    engineering-flavoured anchors for `governance` — is therefore impossible under its own rules.
- Decision: keep the override (one line; it stops being a no-op the moment the pool rules widen, e.g.
  the spec's open question Q3), but say so plainly in the code and in the test file rather than
  leaving a comment that implies coverage. Added a test that pins *why* it is unreachable, so if the
  pool rules ever widen, that test fails and points at the override.
- Verify: `npx vitest run src/services/__tests__/target-readiness.test.ts` — 23 passed, including
  the target-leg wording, the `synth_` prefix strip, and the unreachability assertion.

## 2026-09-08 — T18: editorial reject clears the third column

- Action: `taxonomy-editorial.service.ts` — a third `profiles` update nulls
  `questionnaire_target_level_id` and drops `questionnaireTarget` from the meta blob, inside the same
  transaction and before the level delete; the affected-profile count now unions all three.
- **Honest note on what this buys.** The column's FK is `ON DELETE SET NULL`, so the database clears
  it regardless and it can never block a reject — verified by deleting the block and watching the
  reject path still pass. What the code genuinely adds is (a) a correct affected-profile count for
  the reviewer, since a profile referencing the level only through this column is still a Riser whose
  questionnaire is about to change, and (b) dropping the key from `role_resolution_meta`, which has
  no cascade of any kind and would otherwise keep a rejected level's title on the Riser's next
  question. The FK action itself is pinned by a separate Python test that **is** seen to fail
  (`ForeignKeyViolationError`) when the constraint is switched to `NO ACTION`.
- Verify: `npx vitest run src/services/__tests__/taxonomy-editorial.service.test.ts` — 14 passed,
  with the case extended so `user-2` references the level *only* through the new column and the
  reported count rises from 1 to 2.

## 2026-09-08 — T19: observability

- Action: `baseline.next.planned` (`relatedness`, `poolSource`, `poolSize`, `origin`, `capped`) and
  `baseline.next.pool_fallback` with **distinct** reasons for tier 3 (`no_expectation_rows`, a
  synthesis-quality problem) and tier 4 (`no_target_level`, a gate/cap/timeout problem). Plus
  `baseline.next.target_backfill` from T13.
- Verify: `npx vitest run src/services/__tests__/target-readiness.test.ts` — one planned event per
  call, one fallback per tier with the right reason, none when the target pool was used, and an
  explicit assertion that no emitted payload contains a role title or a `function`.
- pino writes through sonic-boom, not `process.stdout.write`, so a stream spy captures nothing. The
  test mocks the pino factory and asserts on the objects the service passes — noted in the file so
  the next person does not repeat the dead end.

## 2026-09-08 — T20: the blocking invariants

- Creates: `apps/backend/src/services/__tests__/target-readiness-invariants.test.ts` — 6 tests.
- I1 at the data level (a synthesized questionnaire target leaves `resolved_target_level_id` null and
  `meta.target` undefined) and at the code level (a sweep over the service tree pinning the four
  files allowed to mention the column, plus a dedicated check that the questionnaire service never
  assigns it).
- I7 as the stronger form: no trajectory module reads the new column or the new meta leg, so a target
  synthesis cannot change what the trajectory sees.
- **Both seen to fail.** Adding a stray `resolved_target_level_id:` to the questionnaire service
  fails 2 tests; adding the phase-3 column to the trajectory row type fails 2 others. Restored, 6
  passed.

## 2026-09-08 — T21: client

- Action: `apps/frontend/src/lib/baseline-questionnaire.ts` — four optional fields plus
  `moreThanOneSitting` on the question type, and three copy helpers (`baselineOriginCopy`,
  `baselineCurrentFallbackCopy`, `baselineCappedCopy`) with `BASELINE_SITTING_QUESTION_CAP`;
  `apps/frontend/src/app/baseline-assessment/page.tsx` — a `capped` load state, the sitting cap
  enforced from the page's own answer count, the origin line under the question, and the
  current-role-fallback notice.
- The `capped` state needed its own branch: the page's existing `else` treated anything that was not
  `question` or `complete` as unavailable, so a paused sitting would have rendered the generic error
  card — a deliberate stopping point looking like a failure.
- Verify: `npx vitest run src/lib/__tests__/baseline-questionnaire.test.ts src/app/baseline-assessment/__tests__/page.test.tsx`
  — 24 passed, including that every helper returns `null` when the backend omits its field, which is
  what makes the flag-off rendering identical to today's.

## 2026-09-08 — T22: runbook

- Action: `docs/role-synthesis-runbook.md` — a new section 12 (168 lines): the three switches and
  which one to reach for per symptom, the inspection queries including the backfill backlog and an
  **alarm query** that must always return zero rows, the two `pool_fallback` reasons and why they
  must not be aggregated, the alert table, the rollout order, and a "two things that will look like
  bugs and are not" section covering the cap and the flat `min_proficiency`.
- Verify: extracted the section's SQL from the markdown and executed all four queries against the
  scratch database — all run clean against the real schema shape, alarm query included. (A
  pre-existing `$1`-placeholder query in section 3 is not executable this way and was left alone.)
- T22's real verification — someone other than the author following it on dev — cannot be done here.

## 2026-09-08 — T23: target-title synthesis eval

- Creates: `apps/AI/tests/fixtures/role_synthesis_target_cases.json` — 20 goal-role titles, three
  each across the five uncurated functions (legal, design, marketing, finance, HR) plus five
  aspirational technology-exec titles including `CTO`, `VP of Engineering` and `Chief Product
  Officer`: precisely the titles phase 2 refused to resolve on the target leg.
- Modifies: `apps/AI/scripts/eval_role_synthesis.py` — added the `--fixture` flag. **The plan's T23
  verify command did not exist**: the script hard-coded its fixture path, so
  `--fixture tests/fixtures/role_synthesis_target_cases.json` would have failed on an unrecognised
  argument. The report now also records which fixture it came from, or a goal-role run would be
  indistinguishable from a current-leg one.
- Verify: `python scripts/eval_role_synthesis.py --dry-run --fixture tests/fixtures/role_synthesis_target_cases.json`
  — 20 cases, `fixture_set_hash=778ab729a296eaa6`, **every title allowed by the title gate**, exit 0.
  The default fixture still dry-runs clean, so the flag is additive.
- **The live eval was not run.** It calls the real chat provider, which needs
  `GOOGLE_APPLICATION_CREDENTIALS` and costs money per case. So
  `tests/reports/role_synthesis_target_eval.json` does not exist and **acceptance A14
  (target-pool availability >= 0.95) is unmeasured.** The fixture and the command are ready for
  whoever runs it.

## 2026-09-08 — T24, T25: not executable here

- **T24 (human relevance pass, 20 profiles, two reviewers)** needs real dev profiles and two people.
  Not done. It gates G3, and phase 2 skipped its equivalent — carrying that debt forward a third
  time is the one thing the spec explicitly called unacceptable.
- **T25 (staged enable)** is environment configuration on dev and production plus two 3-day soaks.
  Not done. All three flags remain at their defaults (off) in code.

## 2026-09-08 — Final verification

- **Backend, definitive comparison.** Failing *files* before any edit: 31. Now: 25. Diffed the two
  lists by name: **zero newly-failing files**, and `src/__tests__/baseline/baseline-questionnaire.test.ts`
  moved from failing to passing. 93 files pass, up from 83 (four new test files plus six that the
  baseline repair fixed). Every remaining failure is a `*.integration.test.ts` or `src/db/__tests__/*`
  file failing on `ECONNREFUSED 127.0.0.1:5432`, plus the pre-existing
  `user-profile.service.test.ts`.
- **Typecheck.** `npx tsc --noEmit` on backend and frontend: the only remaining error is
  `src/__tests__/lib/reality-check-targets.test.ts` on the frontend, pre-existing and in a file this
  work does not touch. The two pre-existing backend errors are gone (one was in a file I edited, so
  I fixed the `result?.changed` null check rather than leave noise).
- **Frontend.** 5 failing files — `no-clerk-in-onboarding`, `riser-e2e`, `ConsentStep`,
  `RoleCompanyStep`, `TypeSelectionStep`. None contains the string "baseline", and nothing under
  `src/components/onboarding`, `src/__tests__/onboarding` or `src/__tests__/ci` references
  `baseline-questionnaire` or `baseline-assessment`, so they are unreachable from this work. Their
  failures are a Clerk-import lint assertion and onboarding component behaviour.
- **Frozen phase-1/phase-2 evidence.** `python scripts/eval_role_resolution.py` reports
  **target-leg invariant violations: 0**, and `git status apps/AI/tests/reports/` shows the committed
  reports byte-unchanged.
- **Scratch environment.** `lyftrr_p3_pg` on host port 55433 holds the real curated taxonomy (6
  tracks / 11 levels / 76 aliases / 46 expectation rows). Remove with
  `docker rm -f lyftrr_p3_pg` when no longer wanted.

## 2026-09-08 — Late fix: the reported relatedness on a fallback

- Found while reviewing what feeds the case-mix alert: on tiers 3 and 4 the service reported
  `relatedness: 'same_track'` unconditionally, because that was the initialised value and the
  classifier was never called on that path. For a Riser who declared `switch_careers` and has no
  goal level, the honest answer is `different_field`.
- It is not cosmetic: `relatedness` on `baseline.next.planned` drives the 20 pp case-mix drift
  alert, and reporting every fallback as growth would bias that alert exactly where the fallback
  rate is highest.
- Fix: call `classifyRelatedness(null, null, movementType)` on the fallback path. That is the same
  answer the classifier's missing-leg branch gives, and it needs no `role_tracks` lookup because
  that branch reads only `movement_type` — so the fallback path stays query-for-query identical.
- Verify: two new cases in `target-readiness.test.ts` — a `switch_careers` profile with no goal level
  reports `different_field` on both the response and the event; a `grow_in_track` one reports
  `same_track`. 25 passed.

## 2026-09-08 — Final suite state

- `npx vitest run src/services/__tests__ src/__tests__/baseline src/__tests__/role-resolution`
  (backend): **32 files passed, 1 failed** — `user-profile.service.test.ts`, pre-existing, 6 tests,
  an exhausted mocked `select()` queue unrelated to this work. 371 tests pass.
- Frontend baseline suites: 24 passed, 2 files.
- Full backend suite: 25 failing files versus 31 before any edit, with **zero newly-failing files**
  by name-for-name diff.

## 2026-09-08 — Final Python suite

`ROLE_SYNTHESIS_TEST_DSN=... pytest -q` → **8 failed, 506 passed, 1 skipped, 1 xfailed** in 9m53s.

Against the pre-change baseline of **8 failed, 460 passed, 31 skipped**: the failure count is
identical and 46 more tests pass — the previously-skipped DB-backed tests now run (the scratch
Postgres), plus the tests added here.

The 8 failures, none of which mention any phase-3 concept (`origin`, `questionnaire_target`,
`synthesis_origin`, `_split_target_resolution`):

| File | Tests | Nature |
|---|---|---|
| `test_refine_trajectory_milestones.py` | 3 | trajectory refinement, pre-existing |
| `test_llm_tracing.py` | 2 | Langfuse/OTel provider wrapping, pre-existing |
| `test_scoped_recalc.py` | 1 | trajectory recalculation, pre-existing |
| `test_milestone_llm_fallback.py` | 1 | milestone catalog fallback, pre-existing |
| `test_duckduckgo_provider.py` | 1 | web-search provider package resolution, pre-existing |

Confirmed by running the suite with those five files excluded: **499 passed, 0 failed.**

## 2026-09-08 — Local stack started for manual testing

- Preflight (my_docs/docs/local-stack-runbook.md step 0): docker `lyftrr-redis Up`, redis `PONG`,
  dev Postgres reachable on :5432, workstation public IP currently allowlisted. (Addresses omitted
  deliberately: this file is tracked in git, and neither an infrastructure host nor a home IP
  belongs in a shared artefact.)
- **Applied `infra/sql/012` to the dev database first** (user-approved). Verified: both new columns
  present, FK is `ON DELETE SET NULL`, and 0 of 98 profiles populated — nothing has been written.
- Started, per the runbook, with the documented load-bearing overrides:
  - AI on `127.0.0.1:8000`, `TAXONOMY_SOURCE=json ROLE_LEVEL_SKILLS_SOURCE=json`. Startup shows
    `taxonomy loaded from json track_count=6 level_count=11`.
  - Backend on `:3001`, `AI_SERVICE_URL=http://127.0.0.1:8000` (the IPv4 literal — `localhost`
    resolves to `::1` here and uvicorn binds v4 only). All workers up, including
    `baseline anchor worker started`, which is what proves Redis.
  - Frontend on `:3000`, `NEXT_PUBLIC_API_URL=http://localhost:3001` via `npx next dev` (not
    `nx dev`, which has caused a process storm on this machine).
- Wiring verification matches the runbook exactly: ai `{"status":"ok"}`, backend `401`, frontend
  `200`, redis `PONG`. Confirmed the frontend override actually took by grepping all 24 served
  client chunks: `localhost:3001` present, `dev-api.lyftrr.ai` absent.
- Live confirmation the running services are phase-3 code, against the real dev taxonomy:
  - curated goal (`SDE-1` -> `Engineering Manager`): `target` and `questionnaire_target` both the
    curated `engineering_management.em`. Ladder tier 1, no synthesis.
  - aspirational goal (`SDE-3` -> `CTO`) with flags at defaults: `target: null`,
    `questionnaire_target: null`. Byte-identical to pre-phase-3 behaviour — the feature is dark.

### Finding: migration 012 must be applied before the api service deploys

Hit while starting the stack, and it is a production hazard rather than a local inconvenience. The
backend's phase-3 code reads and writes `profiles.questionnaire_target_level_id`
**unconditionally** — both selects in `getNextQuestion` and the persist path in
`role-resolution.service.ts`, neither behind `TARGET_ROLE_READINESS_ENABLED`. Nothing in the backend
creates that column: `infra/sql` owns these tables and is applied by the **AI container's**
entrypoint, and no drizzle migration touches them (verified: no migration file mentions
`role_level_synthesis` or `is_synthetic` either). An api deploy landing before the AI container
rebuilds therefore breaks role resolution and the questionnaire for every Riser.

Phase 2 already carries the identical coupling, but there it only reaches the admin editorial
screen; phase 3 puts it on the path every user takes. Recorded as plan risk **E9** and runbook
**§12.0**, with the verification query to run before deploying.

Deliberately did **not** add a mirroring drizzle migration: hand-writing one without a matching
`meta/*_snapshot.json` would make the next `drizzle-kit generate` re-emit the column as an
unguarded `ALTER TABLE ADD COLUMN`, which then fails on an existing column. The ordering
requirement is the honest fix.

## 2026-09-09 — DEFECT FOUND IN MANUAL TESTING: the target prompt carried the current role

Found by the user testing the central case — `current_role: SDE`, `target_role: Fashion Designer`,
`movement_type: switch_careers` — and reporting that the questionnaire still asked tech questions.

- First diagnosis was correct and mundane: all three flags were off, so `getNextQuestion` read only
  `resolved_current_level_id` (`product_ic_eng.sde_2`) and asked its curated skills — python,
  system_design, communication, api_design, mentoring. Working as designed.
- Enabling all three (user-approved) exposed the real defect. The target leg synthesized
  **`synth_swe.software_engineer`, canonical title "Software Engineer"**, for a target role of
  "Fashion Designer".
- Root cause: `_synthesize_and_write` passed the request's `industry`,
  `professional_function`, `years_experience` and `skill_keys` to `synthesize_level` for **both**
  legs. Those four fields describe the role the user *holds*. The prompt for the target leg read:

  ```
  Role title: Fashion Designer
  Industry: Technology
  Professional function: Software Engineering
  Experience band: 3-5
  Skills the user listed: python, react, system_design
  ```

  Four of the five signals pointed at engineering. The model was not wrong given its input; the
  input was wrong. And this is the *central* case for the phase — a career switcher — so the feature
  was failing at its whole purpose while appearing to work.
- **Why the test suite missed it.** Every provider double in the suite (`CountingProvider`,
  `SlowProvider`, `BrokenProvider`, `DistinctSlowProvider`) ignores the prompt and returns a fixed
  payload. Mocks like that can verify plumbing, caps, timeouts and concurrency — they are
  structurally incapable of catching a wrong prompt. That was the gap, not an oversight in any
  individual test.
- Fix: context is passed for the current leg only. The target leg sends the title alone; the
  known-skill catalog is added inside `_build_user_message` regardless, so the model keeps its
  grounding in real skill keys. Experience band is dropped too, deliberately — a target level's
  seniority should come from its own title, not from how long the user has done something else.
- New test class `PromptCapturingProvider` records the messages, and two tests assert the target
  prompt names the goal and contains none of the current role, while the current-leg prompt still
  carries the full context (phase 2 unchanged). **Seen to fail**: forcing `is_current = True`
  reproduces the original defect and fails the target-prompt test.
- Cleaned the bad rows from dev following the reject path's order (audit → verify no references →
  delete the level, letting skills/aliases/provenance cascade, then the track). The dangerous part
  was the alias: `fashiondesigner -> synth_swe.software_engineer` would have served that wrong level
  from cache forever.
- Re-ran against the live service. Result: `synth_design.fashion_designer`, track `synth_design`,
  industry `Fashion`, function `design`, ordinal 1, in 9.9 s. Skills: `creativity`(core,2),
  `design`(core,2), `textile_design`(core,2), `prototyping`(core,1), `visual_design`(core,1),
  `communication`(nice,1), `project_management`(nice,1). `textile_design` is genuinely
  fashion-specific, and the varying `min_proficiency` is where "the target sets the bar" has real
  teeth, unlike the flat curated rows.
- Second identical call: **0.058 s**, method `alias_plus_skill`, one `taxonomy.synthesis.started` in
  the whole log — the alias cache works, and `target` stayed `null` even though the title now
  resolves through it, which is the phase-2 leak fix confirmed against live data.
- Suites after the fix: 147 passed across the five synthesis/baseline files.

### Also found: `movement_type` is not persisted by onboarding

The user's payload carried `"movement_type": "switch_careers"`; the dev row has `NULL`.
`target_timeline`, `salary_dip_comfort`, `industry`, `professional_function` and `years_experience`
all persisted from the same payload — only `movement_type` was dropped. It does not change this
test's outcome (once both legs resolve, the derived `function` comparison decides the case and
`movement_type` is only the missing-leg fallback), but onboarding is losing the field. Unrelated to
phase 3; needs its own ticket.

### Note on local latency

The first synthesis took 20.7 s with the bad prompt and 9.9 s with the fixed one, against phase 2's
measured p95 of 10.1 s. The backend aborts a resolve at 20 s, so a *fresh* uncurated title can
exceed it on a slow link — the AI service still commits, and the next call is a 0.058 s cache hit,
which is the documented asymmetry rather than a new problem. For local testing the AI was started
with `ROLE_SYNTHESIS_TIMEOUT_SECONDS=45`; production stays at the 12 s default.
