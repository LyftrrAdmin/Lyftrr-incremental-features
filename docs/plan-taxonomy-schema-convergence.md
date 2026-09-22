# Taxonomy Schema Convergence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `infra/sql` the sole creator of the three AI-owned taxonomy tables, and restore the
constraints Drizzle dropped in any environment that already took its shape from Drizzle.

**Architecture:** Three tables — `role_tracks`, `role_levels`, `role_level_synthesis` — are created
by **both** `infra/sql` and Drizzle's `0076_baseline_questionnaire_role_taxonomy_catchup.sql`. Both
use `CREATE TABLE IF NOT EXISTS`, so whichever migrator runs first defines the shape, and Drizzle's
version drops **every constraint except the primary key** (two foreign keys, one unique, one check).
Task 1 removes the tables from Drizzle's generation by taking them off the schema barrel — verified:
drizzle-kit only emits DDL for what the configured entry point exports. Task 2 adds an idempotent
`infra/sql` migration restoring the dropped constraints where they are missing.

**Tech Stack:** TypeScript, Drizzle ORM 0.45 / drizzle-kit 0.31, vitest (backend); PostgreSQL 16 raw
SQL migrations in `infra/sql/` (AI service).

## Global Constraints

- **The two tasks live on DIFFERENT branches.** They are independent — neither consumes anything
  from the other — and each belongs where its numbering and tooling are correct.

  | | branch | why |
  |---|---|---|
  | Task 1 (backend) | `fix/taxonomy-schema-convergence`, off `develop` | `ai-hotfix` is restricted to `apps/AI/` for an isolated merge; this touches `apps/backend/` |
  | Task 2 (`infra/sql`) | **`ai-hotfix`** | see below |

  Task 2 must go on `ai-hotfix`, not `develop`. On `develop`, `infra/sql` stops at `012`, so the
  next free number there is `013` — which **collides** with `ai-hotfix`'s existing
  `013_role_track_ladder_kind.sql`. `develop` also still has the hardcoded migration list in
  `apps/AI/docker-entrypoint.sh`; the discovery rewrite exists only on `ai-hotfix`. Numbering the
  migration `021` and relying on discovery is only correct there.

  A worktree keeps both checked out at once:
  ```bash
  git worktree add -b fix/taxonomy-schema-convergence ../Lyftrr-schema-convergence develop
  ```
- **Do not edit `apps/backend/src/db/migrations/0076_baseline_questionnaire_role_taxonomy_catchup.sql`.**
  It is already applied in every environment that has run migrations. Mutating an applied migration
  is unsafe and would not help: environments that already ran it have their shape fixed, and
  environments that have not will be corrected by Task 2.
- **Do not regenerate Drizzle migrations** (`drizzle-kit generate`). Task 1 changes what the
  generator can see; running it would produce a DROP TABLE migration for the three tables, which
  would destroy AI-owned data. There is no step in this plan that runs it.
- **Next free `infra/sql` migration number is `021`.** The directory contains duplicate `008_*` and
  `010_*` prefixes already; do not add more collisions.
- `apps/AI/docker-entrypoint.sh` **discovers** migrations by numeric prefix in `sort -V` order — it
  no longer uses a hardcoded list, so a new numbered file is picked up with no script edit. Verify
  with `bash -n apps/AI/docker-entrypoint.sh` and by confirming `021` appears in
  `ls -1 infra/sql/[0-9]*.sql | sort -V | tail -1`.
- **Backend tests:** `cd apps/backend && npx vitest run`. Record the pass/fail counts before you
  start and compare against your own measurement, not a number written here.
- **Local Postgres** for migration testing: docker container `infra-postgres-1`,
  `postgresql://postgres:password@localhost:55432/lyftrr`.
- **Adding a UNIQUE constraint over existing rows aborts on `23505`.** Migration `015` on this
  project hit exactly that and left a half-applied schema. Task 2 sweeps duplicates first; this is
  by design, not defensive padding.

---

## File Structure

| File | Responsibility | Task |
|---|---|---|
| `apps/backend/src/db/schema/index.ts` | schema barrel — stops re-exporting the AI-owned tables so drizzle-kit cannot see them | 1 |
| `apps/backend/src/db/schema/role-taxonomy.ts` | typed **read** definitions for the AI-owned tables; gains a comment recording why it is off the barrel | 1 |
| `apps/backend/src/services/baseline-questionnaire.service.ts` | consumer — imports `roleTracks` directly instead of via the barrel | 1 |
| `apps/backend/src/services/taxonomy-editorial.service.ts` | consumer — imports `roleLevels`, `roleTracks`, `roleLevelSynthesis` directly | 1 |
| `apps/backend/src/db/schema/__tests__/no-ai-owned-tables.test.ts` | *create* — fails if an AI-owned table is ever re-added to the barrel | 1 |
| `infra/sql/021_taxonomy_constraint_catchup.sql` | *create* — idempotently restores the dropped FKs, unique and check | 2 |

---

## Task 1: Take the AI-owned tables off the Drizzle schema barrel

**Why:** `drizzle.config.ts` points at `./src/db/schema/index.ts`. drizzle-kit emits `CREATE TABLE`
for every table reachable from there, which is how `0076` came to create three tables the backend
only reads. The file's own header already states the intent — *"Reference to the taxonomy tables
**owned by** infra/sql/006 … The backend **reads** them"* — so a reference schema producing DDL is
the defect.

Verified empirically before writing this plan: `tablesFilter: ['!role_levels']` in
`drizzle.config.ts` is **ignored** by `generate` (the table was still emitted, and drizzle-kit
reported "2 tables"); removing the table from the entry point's exports **does** exclude it
("1 tables", absent from the emitted SQL). The barrel is the only lever that works.

Also verified safe: **no Drizzle migration references these three tables**, and
`profiles.resolved_current_level_id` is declared plain `text()` with no `.references()` — the
cross-service foreign key is created by `infra/sql/009`, which guards on constraint existence. So
nothing in the backend needs these tables to exist at Drizzle-migration time.

**Files:**
- Create: `apps/backend/src/db/schema/__tests__/no-ai-owned-tables.test.ts`
- Modify: `apps/backend/src/db/schema/index.ts:45`
- Modify: `apps/backend/src/db/schema/role-taxonomy.ts:10-15`
- Modify: `apps/backend/src/services/baseline-questionnaire.service.ts:5-10`
- Modify: `apps/backend/src/services/taxonomy-editorial.service.ts:5-13`

**Interfaces:**
- Produces: `roleTracks`, `roleLevels`, `roleLevelSynthesis` remain exported from
  `apps/backend/src/db/schema/role-taxonomy.ts` with unchanged names and types. Only the
  **import path** changes for consumers — from `'../db/schema'` to `'../db/schema/role-taxonomy'`.
- Task 2 consumes nothing from this task; the two are independent and may be reviewed separately.

- [ ] **Step 1: Write the failing test**

Create `apps/backend/src/db/schema/__tests__/no-ai-owned-tables.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import * as barrel from '../index';

// These three tables are created and owned by infra/sql (006_role_taxonomy.sql and
// 011_synthetic_role_levels.sql) and populated by the AI service. The backend only reads
// them.
//
// They must NOT be reachable from this barrel, because drizzle.config.ts points at it and
// drizzle-kit emits CREATE TABLE for everything it can see. That is exactly how
// 0076_baseline_questionnaire_role_taxonomy_catchup.sql came to create all three — without
// the foreign keys, the unique constraint or the check that infra/sql declares. Both sides
// use CREATE TABLE IF NOT EXISTS, so in any environment where Drizzle runs first the weaker
// definition wins permanently.
//
// Import them directly from '../role-taxonomy' for typed reads. Re-exporting them here
// re-arms the bug.
const AI_OWNED = ['roleTracks', 'roleLevels', 'roleLevelSynthesis'] as const;

describe('schema barrel', () => {
  it('does not re-export AI-owned taxonomy tables', () => {
    const leaked = AI_OWNED.filter((name) => name in barrel);
    expect(leaked).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd apps/backend && npx vitest run src/db/schema/__tests__/no-ai-owned-tables.test.ts
```

Expected: FAIL — `expected [ 'roleTracks', 'roleLevels', 'roleLevelSynthesis' ] to deeply equal []`

- [ ] **Step 3: Remove the re-export from the barrel**

In `apps/backend/src/db/schema/index.ts`, delete line 45:

```ts
export * from './role-taxonomy';
```

and replace it with:

```ts
// NOT exported here on purpose. role-taxonomy.ts defines three tables that infra/sql owns and
// creates (006_role_taxonomy.sql, 011_synthetic_role_levels.sql). drizzle.config.ts points at
// this barrel, and drizzle-kit emits CREATE TABLE for everything reachable from it — which is
// how 0076_baseline_questionnaire_role_taxonomy_catchup.sql came to create all three without
// their foreign keys, unique constraint or check. Import them directly from
// './role-taxonomy' for typed reads. See __tests__/no-ai-owned-tables.test.ts.
```

- [ ] **Step 4: Record the reason at the definition site**

In `apps/backend/src/db/schema/role-taxonomy.ts`, extend the existing header comment (which
currently ends `— never on a user's request.`) by appending:

```ts
//
// This file is deliberately NOT re-exported from ./index.ts. drizzle.config.ts points at that
// barrel, so anything reachable from it gets CREATE TABLE emitted by `drizzle-kit generate`.
// These tables are created by infra/sql; a second creator that drops their constraints is how
// 0076_baseline_questionnaire_role_taxonomy_catchup.sql shipped a weaker definition that wins
// in any environment where Drizzle migrates first. Import from this path directly.
```

- [ ] **Step 5: Update the first consumer**

In `apps/backend/src/services/baseline-questionnaire.service.ts`, the import block at lines 5-10 is:

```ts
import {
  profiles,
  roleLevelSkills,
  roleTracks,
  userSkills,
} from '../db/schema';
```

Replace it with:

```ts
import { profiles, roleLevelSkills, userSkills } from '../db/schema';
import { roleTracks } from '../db/schema/role-taxonomy';
```

- [ ] **Step 6: Update the second consumer**

In `apps/backend/src/services/taxonomy-editorial.service.ts`, the import block at lines 5-13 is:

```ts
import {
  profiles,
  roleLevelSkills,
  roleLevelSynthesis,
  roleLevels,
  roleTracks,
  skills,
  taxonomyEditorialQueue,
} from '../db/schema';
```

Replace it with:

```ts
import {
  profiles,
  roleLevelSkills,
  skills,
  taxonomyEditorialQueue,
} from '../db/schema';
import {
  roleLevelSynthesis,
  roleLevels,
  roleTracks,
} from '../db/schema/role-taxonomy';
```

- [ ] **Step 7: Run the test to verify it passes**

```bash
cd apps/backend && npx vitest run src/db/schema/__tests__/no-ai-owned-tables.test.ts
```

Expected: PASS — 1 passed

- [ ] **Step 8: Verify nothing else imported them from the barrel**

```bash
cd C:/Dev/Lyftrr
grep -rn "roleTracks\|roleLevels\|roleLevelSynthesis" apps/backend/src --include=*.ts \
  | grep "db/schema'" || echo "no barrel imports remain"
```

Expected: `no barrel imports remain`. If any file is listed, update its import the same way and say
so in your report — the plan assumed two consumers.

- [ ] **Step 9: Typecheck and run the full backend suite**

```bash
cd apps/backend && npx tsc -p tsconfig.json --noEmit && npx vitest run
```

Expected: typecheck clean; the suite at the pass/fail counts you recorded before starting, plus the
one new test. A new failure is a real regression — report it, do not adjust the test.

- [ ] **Step 10: Commit**

```bash
git add apps/backend/src/db/schema/index.ts apps/backend/src/db/schema/role-taxonomy.ts \
        apps/backend/src/db/schema/__tests__/no-ai-owned-tables.test.ts \
        apps/backend/src/services/baseline-questionnaire.service.ts \
        apps/backend/src/services/taxonomy-editorial.service.ts
git commit -m "fix(backend): stop Drizzle creating the AI-owned taxonomy tables

drizzle.config.ts points at the schema barrel, and drizzle-kit emits CREATE
TABLE for everything reachable from it. That is how 0076 came to create
role_tracks, role_levels and role_level_synthesis -- without the two foreign
keys, the unique constraint and the check that infra/sql declares. Both sides
use CREATE TABLE IF NOT EXISTS, so in any environment where Drizzle migrates
first the weaker definition wins permanently.

Taking them off the barrel is the only lever that works: tablesFilter is
ignored by \`drizzle-kit generate\` (verified -- the table is still emitted).
The definitions stay for typed reads and are imported directly.

Safe: no Drizzle migration references these tables, and
profiles.resolved_current_level_id is plain text() with no .references() --
the cross-service FK is created by infra/sql/009 behind an existence guard."
```

---

## Task 2: Restore the dropped constraints where they are missing

**Why:** Task 1 stops the divergence recurring, but it does not repair an environment whose tables
were already created by `0076`. Existing production and staging are fine — `infra/sql/006` ran in
June, three months before `0076` existed, so `0076` was a no-op there. Every environment created
after 15-Sep-2026 takes Drizzle's weaker shape, because `deploy-prod.yml` runs `lyftrr-migrate`
before `lyftrr-ai-migrate`.

**Files:**
- Create: `infra/sql/021_taxonomy_constraint_catchup.sql`

**Interfaces:**
- Consumes nothing from Task 1. The two tasks are independent.
- Produces: no code interface. After this migration, `role_levels` and `role_level_synthesis` carry
  the same constraints in every environment regardless of which migrator created them.

- [ ] **Step 1: Write the migration**

Create `infra/sql/021_taxonomy_constraint_catchup.sql`:

```sql
-- Restore the constraints Drizzle's 0076 dropped.
--
-- role_tracks, role_levels and role_level_synthesis are created by BOTH
-- infra/sql (006, 011) and apps/backend/src/db/migrations/0076_baseline_
-- questionnaire_role_taxonomy_catchup.sql. Both use CREATE TABLE IF NOT EXISTS,
-- so whichever migrator runs first defines the shape -- and Drizzle's version
-- carries only the primary key, dropping two foreign keys, one unique
-- constraint and one check.
--
-- Existing prod and staging are unaffected: 006 ran in June, months before 0076
-- existed, so 0076 was a no-op there and the constraints are already present.
-- Every environment created after 15-Sep-2026 gets the weak shape, because
-- deploy-prod.yml runs lyftrr-migrate before lyftrr-ai-migrate.
--
-- Every statement below is guarded on the constraint not already existing, so
-- this is a no-op on a correctly-shaped database and safe to re-run.
--
-- Apply after 020_role_resolution_adjudication.sql.

-- role_levels.track_id -> role_tracks(track_id)
DO $$
BEGIN
  IF to_regclass('role_levels') IS NOT NULL
     AND to_regclass('role_tracks') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.table_constraints
       WHERE constraint_name = 'role_levels_track_id_fkey'
     ) THEN
    -- A row whose track is absent would make the FK fail. Nothing should create
    -- one, but an environment that seeded levels before tracks can hold them,
    -- and the migrate job aborting mid-run leaves a half-applied schema.
    DELETE FROM role_levels l
     WHERE NOT EXISTS (SELECT 1 FROM role_tracks t WHERE t.track_id = l.track_id);

    ALTER TABLE role_levels
      ADD CONSTRAINT role_levels_track_id_fkey
      FOREIGN KEY (track_id) REFERENCES role_tracks(track_id) ON DELETE CASCADE;
  END IF;
END $$;

-- UNIQUE (track_id, ordinal) on role_levels.
--
-- ordinal is a per-track ALLOCATION key, not a seniority: the synthesis writer
-- assigns it in insertion order within a track. Uniqueness per track is what
-- makes it an allocation key at all.
--
-- Duplicates are swept first. Adding a UNIQUE constraint over existing rows
-- raises 23505, and with ON_ERROR_STOP=1 plus set -e in docker-entrypoint.sh
-- that aborts the migrate job and leaves the AI schema half-applied. Migration
-- 015 hit exactly this.
DO $$
BEGIN
  IF to_regclass('role_levels') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.table_constraints
       WHERE constraint_name = 'role_levels_track_id_ordinal_key'
     ) THEN
    DELETE FROM role_levels a
     USING role_levels b
     WHERE a.level_id > b.level_id
       AND a.track_id = b.track_id
       AND a.ordinal = b.ordinal;

    ALTER TABLE role_levels
      ADD CONSTRAINT role_levels_track_id_ordinal_key UNIQUE (track_id, ordinal);
  END IF;
END $$;

-- role_level_synthesis.level_id -> role_levels(level_id)
DO $$
BEGIN
  IF to_regclass('role_level_synthesis') IS NOT NULL
     AND to_regclass('role_levels') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.table_constraints
       WHERE constraint_name = 'role_level_synthesis_level_id_fkey'
     ) THEN
    DELETE FROM role_level_synthesis s
     WHERE NOT EXISTS (SELECT 1 FROM role_levels l WHERE l.level_id = s.level_id);

    ALTER TABLE role_level_synthesis
      ADD CONSTRAINT role_level_synthesis_level_id_fkey
      FOREIGN KEY (level_id) REFERENCES role_levels(level_id) ON DELETE CASCADE;
  END IF;
END $$;

-- role_level_synthesis.synthesized_by -> users(id)
--
-- users is created by Drizzle and always exists by the time this runs, but the
-- guard costs nothing and keeps this file runnable against a partially built
-- database.
DO $$
BEGIN
  IF to_regclass('role_level_synthesis') IS NOT NULL
     AND to_regclass('users') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.table_constraints
       WHERE constraint_name = 'role_level_synthesis_synthesized_by_fkey'
     ) THEN
    UPDATE role_level_synthesis s
       SET synthesized_by = NULL
     WHERE s.synthesized_by IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = s.synthesized_by);

    ALTER TABLE role_level_synthesis
      ADD CONSTRAINT role_level_synthesis_synthesized_by_fkey
      FOREIGN KEY (synthesized_by) REFERENCES users(id) ON DELETE SET NULL;
  END IF;
END $$;

-- role_level_synthesis.status CHECK
DO $$
BEGIN
  IF to_regclass('role_level_synthesis') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.table_constraints
       WHERE constraint_name = 'role_level_synthesis_status_check'
     ) THEN
    UPDATE role_level_synthesis
       SET status = 'active'
     WHERE status NOT IN ('active', 'promoted', 'rejected');

    ALTER TABLE role_level_synthesis
      ADD CONSTRAINT role_level_synthesis_status_check
      CHECK (status IN ('active', 'promoted', 'rejected'));
  END IF;
END $$;
```

- [ ] **Step 2: Verify the constraint names match what Postgres actually generates**

The guards above are keyed on names. If `infra/sql/006` produced different ones, the migration will
try to add a duplicate constraint and fail. Check against the local database, which took its shape
from `infra/sql`:

```bash
cd C:/Dev/Lyftrr
docker exec infra-postgres-1 psql -U postgres -d lyftrr -tA -c "
SELECT conrelid::regclass || ' -> ' || conname
  FROM pg_constraint
 WHERE conrelid IN ('role_levels'::regclass, 'role_level_synthesis'::regclass)
   AND contype IN ('f','u','c')
 ORDER BY 1;"
```

Expected — the five names used above:
```
role_level_synthesis -> role_level_synthesis_level_id_fkey
role_level_synthesis -> role_level_synthesis_status_check
role_level_synthesis -> role_level_synthesis_synthesized_by_fkey
role_levels -> role_levels_track_id_fkey
role_levels -> role_levels_track_id_ordinal_key
```

If any name differs, correct the migration to match and report the difference — Postgres's
auto-generated names are what the guards must test.

- [ ] **Step 3: Verify it is a no-op on a correctly-shaped database**

The local database has the `infra/sql` shape, so this migration should change nothing and succeed
three times running:

```bash
cd C:/Dev/Lyftrr
for i in 1 2 3; do
  docker exec -i infra-postgres-1 psql -U postgres -d lyftrr -q \
    < infra/sql/021_taxonomy_constraint_catchup.sql && echo "run $i ok"
done
docker exec infra-postgres-1 psql -U postgres -d lyftrr -tA -c \
  "SELECT 'levels=' || count(*) FROM role_levels;"
```

Expected: three `ok` lines, and the row count unchanged from before the run. **Record the count
before and after** — a sweep that deletes rows on a correct database means a guard is wrong.

- [ ] **Step 4: Prove it repairs the weak shape**

This is the case the migration exists for. Build a database with Drizzle's definition and confirm
the constraints are added:

```bash
cd C:/Dev/Lyftrr
docker exec infra-postgres-1 psql -U postgres -c \
  "DROP DATABASE IF EXISTS lyftrr_weak; CREATE DATABASE lyftrr_weak;"

docker exec -i infra-postgres-1 psql -U postgres -d lyftrr_weak -q <<'SQL'
CREATE TABLE "users" ("id" uuid PRIMARY KEY);
CREATE TABLE "role_tracks" (
  "track_id" text PRIMARY KEY NOT NULL,
  "display_name" text NOT NULL,
  "industry" text, "function" text,
  "is_synthetic" boolean DEFAULT false NOT NULL);
CREATE TABLE "role_levels" (
  "level_id" text PRIMARY KEY NOT NULL,
  "track_id" text NOT NULL,
  "ordinal" integer NOT NULL,
  "canonical_title" text NOT NULL,
  "is_synthetic" boolean DEFAULT false NOT NULL);
CREATE TABLE "role_level_synthesis" (
  "normalized_title" text PRIMARY KEY NOT NULL,
  "level_id" text NOT NULL, "raw_title" text NOT NULL,
  "model" text NOT NULL, "prompt_version" text NOT NULL,
  "raw_response" jsonb, "status" text DEFAULT 'active' NOT NULL,
  "synthesized_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "reviewed_at" timestamp with time zone);
-- Data the sweeps must handle: a duplicate (track_id, ordinal) and an orphan level.
INSERT INTO role_tracks (track_id, display_name) VALUES ('t1','Track One');
INSERT INTO role_levels (level_id, track_id, ordinal, canonical_title) VALUES
  ('a','t1',1,'A'), ('b','t1',1,'B dup ordinal'), ('orphan','ghost_track',2,'Orphan');
SQL

docker exec -i infra-postgres-1 psql -U postgres -d lyftrr_weak -q \
  < infra/sql/021_taxonomy_constraint_catchup.sql && echo "APPLIED OK"

docker exec infra-postgres-1 psql -U postgres -d lyftrr_weak -tA -c "
SELECT conrelid::regclass || ' -> ' || conname FROM pg_constraint
 WHERE conrelid IN ('role_levels'::regclass,'role_level_synthesis'::regclass)
   AND contype IN ('f','u','c') ORDER BY 1;
SELECT 'remaining_levels=' || count(*) FROM role_levels;"
```

Expected: `APPLIED OK`, all five constraints listed, and `remaining_levels=1` — the orphan and one
of the duplicate pair swept. Drop the scratch database afterwards:

```bash
docker exec infra-postgres-1 psql -U postgres -c "DROP DATABASE lyftrr_weak;"
```

- [ ] **Step 5: Confirm the entrypoint discovers it**

```bash
cd C:/Dev/Lyftrr
bash -n apps/AI/docker-entrypoint.sh && echo "SYNTAX OK"
ls -1 infra/sql/[0-9]*.sql | sed 's/.*\///' | sort -V | tail -2
```

Expected: `SYNTAX OK`, and `021_taxonomy_constraint_catchup.sql` last. No edit to the entrypoint is
needed — it discovers by numeric prefix. If you find yourself adding a filename to a list, stop:
that list was removed deliberately after it silently swallowed four migrations.

- [ ] **Step 6: Commit**

```bash
git add infra/sql/021_taxonomy_constraint_catchup.sql
git commit -m "fix(sql): restore the taxonomy constraints Drizzle's 0076 dropped

role_tracks, role_levels and role_level_synthesis are created by both
infra/sql and Drizzle's 0076, both with CREATE TABLE IF NOT EXISTS, so
whichever migrator runs first defines the shape. Drizzle's version carries
only the primary key -- dropping two foreign keys, a unique constraint and a
check.

Existing prod and staging are unaffected: 006 ran in June, months before 0076
existed. Environments created after 15-Sep-2026 take the weak shape, because
deploy-prod.yml runs lyftrr-migrate before lyftrr-ai-migrate.

Every statement is guarded on the constraint not already existing, so this is
a no-op on a correctly-shaped database. Duplicates and orphans are swept
before each constraint is added: adding UNIQUE over existing rows raises 23505
and aborts the migrate job mid-run, which is what migration 015 hit."
```

---

## Done criteria

- [ ] `npx vitest run` in `apps/backend` at its pre-existing counts, plus the new barrel test
- [ ] `npx tsc -p tsconfig.json --noEmit` clean
- [ ] No file imports `roleTracks` / `roleLevels` / `roleLevelSynthesis` from `'../db/schema'`
- [ ] `infra/sql/021` is a no-op on the local database over three consecutive runs, row counts unchanged
- [ ] `infra/sql/021` adds all five constraints to a Drizzle-shaped database and sweeps the orphan and duplicate
- [ ] `bash -n apps/AI/docker-entrypoint.sh` passes and `021` is discovered without a script edit
- [ ] Task 1 committed on `fix/taxonomy-schema-convergence`; Task 2 committed on `ai-hotfix`

## Deploy notes

`infra/sql/021` runs via `lyftrr-ai-migrate` like every other AI migration. No env var, no ordering
change, no Redis impact. It is a no-op on existing production and staging — its purpose is every
environment built from here on.
