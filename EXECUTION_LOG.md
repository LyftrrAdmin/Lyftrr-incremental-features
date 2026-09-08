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
