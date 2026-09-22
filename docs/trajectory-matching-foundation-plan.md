# Trajectory Matching — Foundation Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the role taxonomy trustworthy — seniority that means seniority, ladder shape as data, catalog level ids actually read, and a role-resolution cache that can hit — so that the matching slice (S3, S5–S7) has sound foundations to build on.

**Architecture:** Four independent workstreams from `docs/trajectory-matching-design.md`: **S1** adds `role_levels.seniority_rank` and migrates every seniority reader off `ordinal` (which for synthetic levels is an allocation counter, not a seniority); **S2a** surfaces `career_trajectories.start_level_id` / `target_level_id` through retrieval and backfills them; **S2b** repairs the Python↔Node role-resolution input hash (currently a guaranteed mismatch) and threads skill proficiency into resolution; **S4** replaces the hardcoded `is_management_track` predicate with a `ladder_kind` column on the track.

**Tech Stack:** Python 3.12, FastAPI, asyncpg, pydantic v2, pytest + pytest-asyncio, Postgres 16 (raw SQL migrations in `infra/sql/`).

## Global Constraints

- **Branch:** `ai-hotfix`. Do not merge to `develop` or `main` without explicit instruction.
- **Working directory for all commands:** `C:\Dev\Lyftrr\apps\AI`.
- **Always set mock providers before running pytest.** `apps/AI/.env` sets `LLM_CHAT_PROVIDER=vertex`, `LLM_EMBEDDING_PROVIDER=vertex`, `LLM_TRACING_ENABLED=true`, and pytest loads it. Without the overrides below the suite makes **real billed Vertex calls** and takes ~13 minutes instead of ~30 seconds:
  ```
  LLM_CHAT_PROVIDER=mock LLM_EMBEDDING_PROVIDER=mock LLM_TRACING_ENABLED=false pytest ...
  ```
  On PowerShell: `$env:LLM_CHAT_PROVIDER="mock"; $env:LLM_EMBEDDING_PROVIDER="mock"; $env:LLM_TRACING_ENABLED="false"`
- **Baseline test state:** 9 pre-existing failures, 639 passing. Do not attempt to fix the 9; three of them (`test_aspiration_realism.py`) are S10 work. Your changes must not increase the count.
- **Next free migration number is `013`.** `infra/sql/` already contains duplicate `008_*` and `010_*` prefixes; do not add more collisions.
- **`ordinal` is not seniority.** After Task 3, no code outside `_allocate_ordinal` and uniqueness handling may read `LevelRecord.ordinal` as a seniority signal.
- **Migrations must be idempotent** (`ADD COLUMN IF NOT EXISTS`) and must degrade: the taxonomy loader runs against databases that have not been migrated, using the `_fetch_first_supported` pattern.
- **No live DB access from the dev machine.** `DATABASE_URL` times out. Every test in this plan runs against fixtures or the JSON taxonomy — none requires Postgres.

---

## File Structure

| File | Responsibility | Task |
|---|---|---|
| `infra/sql/013_role_track_ladder_kind.sql` | *create* — `role_tracks.ladder_kind` | 1 |
| `infra/sql/014_role_level_seniority_rank.sql` | *create* — `role_levels.seniority_rank` + backfill | 2 |
| `apps/AI/app/services/taxonomy/types.py` | `TrackRecord.ladder_kind`, `LevelRecord.seniority_rank`, drop `is_management_track` | 1, 2 |
| `apps/AI/app/services/taxonomy/loader.py` | parse both new fields from JSON and Postgres | 1, 2 |
| `apps/AI/taxonomy/v1/taxonomy.json` | seed `ladder_kind` | 1 |
| `apps/AI/app/services/movement_classify.py` | read `ladder_kind` + `seniority_rank`; level ids from columns | 1, 3, 4 |
| `apps/AI/app/services/aspiration_realism.py` | `_is_reverse_transition` reads `ladder_kind` | 1 |
| `apps/AI/app/services/query_normalize.py` | `targets_management` reads `ladder_kind` | 1 |
| `apps/AI/app/services/taxonomy/synthetic_level_writer.py` | write `seniority_rank` from `ordinal_hint` | 2 |
| `apps/AI/app/schemas.py` | `TrajectorySearchItem.start_level_id` / `.target_level_id` | 4 |
| `apps/AI/app/services/trajectory_retrieval.py` | select the level-id columns | 4 |
| `apps/AI/scripts/backfill_trajectory_level_ids.py` | *create* — backfill catalog level ids | 5 |
| `apps/AI/app/services/taxonomy/profile_resolution_cache.py` | hash parity with Node + proficiency | 6 |
| `apps/AI/app/services/bff_trajectory_catalog.py` | pass proficiency into resolution | 6 |

---

## Task 1: Replace `is_management_track` with `ladder_kind`

**Why:** `LevelRecord.is_management_track` is hardcoded to `track_id == "engineering_management"`, so it is `False` for every non-engineering ladder — a marketing IC→management move is invisible to the only role-shape logic in the system. Its branch in `classify_movement` is also dead code (both sides return the same value).

**Files:**
- Create: `infra/sql/013_role_track_ladder_kind.sql`
- Modify: `apps/AI/app/services/taxonomy/types.py`
- Modify: `apps/AI/app/services/taxonomy/loader.py`
- Modify: `apps/AI/taxonomy/v1/taxonomy.json`
- Modify: `apps/AI/app/services/movement_classify.py`
- Modify: `apps/AI/app/services/aspiration_realism.py:320-327`
- Modify: `apps/AI/app/services/query_normalize.py:79-82`
- Test: `apps/AI/tests/test_movement_classify.py`

**Interfaces:**
- Produces: `TrackRecord.ladder_kind: str` (default `"ic"`); `LevelRecord.ladder_kind -> str` property delegating to its track. Task 3 and later slices read these.
- Removes: `LevelRecord.is_management_track`. No code may reference it after this task.

- [ ] **Step 1: Write the failing test**

Add to `apps/AI/tests/test_movement_classify.py`:

```python
def test_ladder_kind_drives_ic_to_management_for_any_track() -> None:
    """A non-engineering management ladder must produce ic_to_management.

    is_management_track was hardcoded to track_id == "engineering_management",
    so a marketing (or any other) management ladder was invisible to it.
    """
    from app.services.taxonomy.types import LevelRecord, TrackRecord

    ic_track = TrackRecord(
        track_id="marketing_ic", display_name="Marketing IC", function="Marketing"
    )
    mgmt_track = TrackRecord(
        track_id="marketing_mgmt",
        display_name="Marketing Management",
        function="Marketing",
        ladder_kind="management",
    )
    start = LevelRecord(
        level_id="marketing_ic.analyst",
        track_id="marketing_ic",
        ordinal=1,
        canonical_title="Marketing Analyst",
        track=ic_track,
    )
    target = LevelRecord(
        level_id="marketing_mgmt.manager",
        track_id="marketing_mgmt",
        ordinal=1,
        canonical_title="Marketing Manager",
        track=mgmt_track,
    )
    roles = ResolvedRoles(start=start, target=target)
    mov = classify_movement(start, target)
    assert mov == Movement.HORIZONTAL
    assert movement_to_transition_type(mov, roles) == "ic_to_management"
```

Add `ResolvedRoles` to the imports at the top of that file:

```python
from app.services.taxonomy.types import ResolvedRoles
```

- [ ] **Step 2: Run test to verify it fails**

```
$env:LLM_CHAT_PROVIDER="mock"; $env:LLM_EMBEDDING_PROVIDER="mock"; $env:LLM_TRACING_ENABLED="false"
pytest tests/test_movement_classify.py::test_ladder_kind_drives_ic_to_management_for_any_track -v
```
Expected: FAIL — `TypeError: TrackRecord.__init__() got an unexpected keyword argument 'ladder_kind'`

- [ ] **Step 3: Add `ladder_kind` to `TrackRecord` and replace the predicate**

In `apps/AI/app/services/taxonomy/types.py`, add the field to `TrackRecord`:

```python
@dataclass(frozen=True)
class TrackRecord:
    track_id: str
    display_name: str
    industry: str = ""
    function: str = ""
    #: True for LLM-synthesized tracks. Defaults False so every existing call
    #: site, fixture and JSON payload stays valid untouched, and a database that
    #: has not run 011 yet loads as entirely curated.
    is_synthetic: bool = False
    #: Ladder shape: "ic" | "management" | ... Open vocabulary on purpose -- a
    #: new ladder shape must not require a migration or a code change. Replaces
    #: the old is_management_track predicate, which was hardcoded to a single
    #: track_id and therefore False for every non-engineering ladder.
    ladder_kind: str = "ic"
```

In the same file, replace the `is_management_track` property on `LevelRecord`:

```python
    @property
    def ladder_kind(self) -> str:
        return self.track.ladder_kind if self.track else "ic"
```

- [ ] **Step 4: Update the three call sites and delete the dead branch**

`apps/AI/app/services/movement_classify.py` — `classify_movement`:

```python
def classify_movement(
    start: LevelRecord | None,
    target: LevelRecord | None,
) -> Movement:
    if start is None or target is None:
        return Movement.UNKNOWN
    if start.track_id != target.track_id:
        # Both arms of the old is_management_track branch here returned
        # HORIZONTAL. The ladder-shape distinction that branch was reaching for
        # lives in movement_to_transition_type, which is where it is used.
        return Movement.HORIZONTAL
    if target.ordinal > start.ordinal:
        return Movement.VERTICAL
    if target.ordinal == start.ordinal:
        return Movement.LATERAL
    return Movement.UNKNOWN
```

Same file, `movement_to_transition_type`:

```python
    if (
        target
        and start
        and target.ladder_kind == "management"
        and start.ladder_kind != "management"
    ):
        return "ic_to_management"
```

`apps/AI/app/services/aspiration_realism.py:323`:

```python
    if start.ladder_kind == "management" and target.ladder_kind != "management":
        return True
```

`apps/AI/app/services/query_normalize.py:81`:

```python
        targets_management = (
            target_lv.ladder_kind == "management" and start_lv.ladder_kind != "management"
        )
```

- [ ] **Step 5: Run the test to verify it passes**

```
pytest tests/test_movement_classify.py::test_ladder_kind_drives_ic_to_management_for_any_track -v
```
Expected: PASS

- [ ] **Step 6: Verify no reference to the removed predicate survives**

```
grep -rn "is_management_track" apps/AI/app apps/AI/tests
```
Expected: no output. If anything matches, convert it to `ladder_kind == "management"`.

- [ ] **Step 7: Load `ladder_kind` from JSON and Postgres**

`loader.py`, in `_parse_taxonomy_payload`, extend the `TrackRecord` construction:

```python
        track = TrackRecord(
            track_id=str(tr.get("track_id") or ""),
            display_name=str(tr.get("display_name") or ""),
            industry=str(tr.get("industry") or ""),
            function=str(tr.get("function") or ""),
            is_synthetic=bool(tr.get("is_synthetic")),
            ladder_kind=str(tr.get("ladder_kind") or "ic"),
        )
```

`loader.py`, in `load_taxonomy_from_postgres`, add a preferred query ahead of the existing two so an un-migrated database still loads:

```python
        track_rows = await _fetch_first_supported(
            conn,
            "SELECT track_id, display_name, industry, function, is_synthetic, ladder_kind FROM role_tracks",
            "SELECT track_id, display_name, industry, function, is_synthetic FROM role_tracks",
            "SELECT track_id, display_name, industry, function FROM role_tracks",
        )
```

In the same function, carry it onto the record and the payload:

```python
            track_meta[tid] = TrackRecord(
                track_id=tid,
                display_name=str(tr["display_name"]),
                industry=str(tr["industry"] or ""),
                function=str(tr["function"] or ""),
                is_synthetic=_row_flag(tr, "is_synthetic"),
                ladder_kind=(
                    str(tr["ladder_kind"])
                    if "ladder_kind" in tr.keys() and tr["ladder_kind"]
                    else "ic"
                ),
            )
```

```python
            tracks_payload.append(
                {
                    "track_id": tid,
                    "display_name": meta.display_name,
                    "industry": meta.industry,
                    "function": meta.function,
                    "is_synthetic": meta.is_synthetic,
                    "ladder_kind": meta.ladder_kind,
                    "levels": sorted(levels_by_track.get(tid, []), key=lambda x: x["ordinal"]),
                }
            )
```

- [ ] **Step 8: Seed `ladder_kind` in the JSON taxonomy**

In `apps/AI/taxonomy/v1/taxonomy.json`, on the `engineering_management` track object only, add the key alongside `track_id`:

```json
"ladder_kind": "management",
```

- [ ] **Step 9: Write the migration**

Create `infra/sql/013_role_track_ladder_kind.sql`:

```sql
-- Ladder shape as data, replacing the hardcoded is_management_track predicate.
-- Open vocabulary ('ic' | 'management' | 'specialist' | ...) on purpose: a new
-- ladder shape must not require a migration. Apply after 012.

ALTER TABLE role_tracks
  ADD COLUMN IF NOT EXISTS ladder_kind TEXT NOT NULL DEFAULT 'ic';

UPDATE role_tracks
   SET ladder_kind = 'management'
 WHERE track_id = 'engineering_management'
   AND ladder_kind <> 'management';
```

- [ ] **Step 10: Run the full suite and confirm no regression**

```
pytest -q -p no:randomly
```
Expected: `9 failed, 640 passed` (the 9 pre-existing failures, one more pass than the 639 baseline).

- [ ] **Step 11: Commit**

```bash
git add infra/sql/013_role_track_ladder_kind.sql apps/AI/app/services/taxonomy/types.py apps/AI/app/services/taxonomy/loader.py apps/AI/taxonomy/v1/taxonomy.json apps/AI/app/services/movement_classify.py apps/AI/app/services/aspiration_realism.py apps/AI/app/services/query_normalize.py apps/AI/tests/test_movement_classify.py
git commit -m "feat(taxonomy): replace is_management_track with track ladder_kind"
```

---

## Task 2: Add `seniority_rank` to levels

**Why:** `_allocate_ordinal` assigns `max(ordinal) + 1` per track and documents itself as *"an allocation counter, not a seniority."* Every LLM-synthesized level — i.e. every non-engineering role — therefore carries an ordinal encoding synthesis insertion order. `movement_classify` reads `ordinal` as seniority, so a CMO synthesized before a Marketing Manager gets the **lower** rank.

**Files:**
- Create: `infra/sql/014_role_level_seniority_rank.sql`
- Modify: `apps/AI/app/services/taxonomy/types.py`
- Modify: `apps/AI/app/services/taxonomy/loader.py`
- Modify: `apps/AI/app/services/taxonomy/synthetic_level_writer.py`
- Test: `apps/AI/tests/test_taxonomy_seniority.py` *(create)*

**Interfaces:**
- Produces: `LevelRecord.seniority_rank: int | None`. Task 3 reads it. `None` means *unknown seniority*, never "zero" and never "fall back to ordinal".

- [ ] **Step 1: Write the failing test**

Create `apps/AI/tests/test_taxonomy_seniority.py`:

```python
"""seniority_rank is a seniority; ordinal is an allocation counter."""

from __future__ import annotations

from app.services.taxonomy.loader import _parse_taxonomy_payload, get_level_by_id


def test_seniority_rank_is_read_independently_of_ordinal() -> None:
    """A synthetic track allocates ordinals in insertion order, so ordinal and
    seniority can disagree. The record must carry both, unmodified."""
    _parse_taxonomy_payload(
        {
            "version": "test",
            "tracks": [
                {
                    "track_id": "marketing_mgmt",
                    "display_name": "Marketing Management",
                    "function": "Marketing",
                    "is_synthetic": True,
                    "ladder_kind": "management",
                    "levels": [
                        # CMO was synthesized first, so it holds ordinal 1.
                        {
                            "level_id": "marketing_mgmt.cmo",
                            "ordinal": 1,
                            "seniority_rank": 5,
                            "canonical_title": "Chief Marketing Officer",
                        },
                        {
                            "level_id": "marketing_mgmt.manager",
                            "ordinal": 2,
                            "seniority_rank": 3,
                            "canonical_title": "Marketing Manager",
                        },
                    ],
                }
            ],
        }
    )
    cmo = get_level_by_id("marketing_mgmt.cmo")
    mgr = get_level_by_id("marketing_mgmt.manager")
    assert cmo is not None and mgr is not None
    # Ordinal says CMO is junior to Manager. Seniority says the opposite.
    assert cmo.ordinal < mgr.ordinal
    assert cmo.seniority_rank > mgr.seniority_rank


def test_curated_level_without_explicit_rank_falls_back_to_ordinal() -> None:
    """Mirrors migration 014: for curated levels, ordinal already IS seniority.

    Without this the shipped JSON taxonomy (which has no seniority_rank) would
    load every curated level as unknown-seniority and switch filter_vertical
    into exact-identity-only mode.
    """
    _parse_taxonomy_payload(
        {
            "version": "test",
            "tracks": [
                {
                    "track_id": "t",
                    "display_name": "T",
                    "levels": [
                        {"level_id": "t.a", "ordinal": 2, "canonical_title": "A"}
                    ],
                }
            ],
        }
    )
    rec = get_level_by_id("t.a")
    assert rec is not None
    assert rec.seniority_rank == 2


def test_synthetic_level_without_explicit_rank_is_none_not_ordinal() -> None:
    """For synthetic levels ordinal is an allocation counter, so absent
    seniority must stay unknown rather than silently becoming a comparable."""
    _parse_taxonomy_payload(
        {
            "version": "test",
            "tracks": [
                {
                    "track_id": "t",
                    "display_name": "T",
                    "is_synthetic": True,
                    "levels": [
                        {"level_id": "t.a", "ordinal": 7, "canonical_title": "A"}
                    ],
                }
            ],
        }
    )
    rec = get_level_by_id("t.a")
    assert rec is not None
    assert rec.seniority_rank is None
```

- [ ] **Step 2: Run tests to verify they fail**

```
pytest tests/test_taxonomy_seniority.py -v
```
Expected: FAIL — `AttributeError: 'LevelRecord' object has no attribute 'seniority_rank'`

- [ ] **Step 3: Add the field to `LevelRecord`**

In `apps/AI/app/services/taxonomy/types.py`, add to `LevelRecord`:

```python
    #: Seniority on this ladder. Distinct from ``ordinal``, which is only an
    #: allocation counter for synthetic levels (see
    #: synthetic_level_writer._allocate_ordinal). None means unknown seniority:
    #: callers must skip seniority comparisons rather than fall back to
    #: ``ordinal``, which would reinstate the bug this field exists to fix.
    seniority_rank: int | None = None
```

Place it after `is_synthetic` so existing positional construction is unaffected.

- [ ] **Step 4: Parse it in both loader paths**

In `loader.py`, `_parse_taxonomy_payload`, extend the `LevelRecord` construction:

```python
            ordinal = int(lv.get("ordinal") or 0)
            # A level inherits its track's flag: a synthetic track has no
            # curated levels, and the writer sets both.
            is_synth = bool(lv.get("is_synthetic")) or track.is_synthetic
            raw_rank = lv.get("seniority_rank")
            if raw_rank is not None:
                seniority_rank: int | None = int(raw_rank)
            elif is_synth:
                # For synthetic levels `ordinal` is an allocation counter, so an
                # absent rank must stay unknown rather than become a comparable.
                seniority_rank = None
            else:
                # Curated ladders: ordinal already IS seniority. Mirrors the
                # `WHERE is_synthetic = false` arm of migration 014, and keeps
                # the shipped JSON taxonomy (which carries no seniority_rank)
                # behaving exactly as it does today.
                seniority_rank = ordinal
            rec = LevelRecord(
                level_id=level_id,
                track_id=track.track_id,
                ordinal=ordinal,
                canonical_title=str(lv.get("canonical_title") or ""),
                aliases=aliases,
                track=track,
                is_synthetic=is_synth,
                seniority_rank=seniority_rank,
            )
```

In `load_taxonomy_from_postgres`, add a preferred level query ahead of the existing two:

```python
        level_rows = await _fetch_first_supported(
            conn,
            """
            SELECT l.level_id, l.track_id, l.ordinal, l.canonical_title,
                   l.is_synthetic, l.seniority_rank,
                   t.display_name, t.industry, t.function
            FROM role_levels l
            JOIN role_tracks t ON t.track_id = l.track_id
            ORDER BY l.track_id, l.ordinal, l.level_id
            """,
            """
            SELECT l.level_id, l.track_id, l.ordinal, l.canonical_title,
                   l.is_synthetic,
                   t.display_name, t.industry, t.function
            FROM role_levels l
            JOIN role_tracks t ON t.track_id = l.track_id
            ORDER BY l.track_id, l.ordinal, l.level_id
            """,
            """
            SELECT l.level_id, l.track_id, l.ordinal, l.canonical_title,
                   t.display_name, t.industry, t.function
            FROM role_levels l
            JOIN role_tracks t ON t.track_id = l.track_id
            ORDER BY l.track_id, l.ordinal, l.level_id
            """,
        )
```

And carry it into the per-level payload dict in the same function:

```python
            levels_by_track.setdefault(tid, []).append(
                {
                    "level_id": lid,
                    "ordinal": int(lr["ordinal"]),
                    "canonical_title": canon,
                    "aliases": list(dict.fromkeys(al)),
                    "is_synthetic": _row_flag(lr, "is_synthetic"),
                    "seniority_rank": (
                        lr["seniority_rank"] if "seniority_rank" in lr.keys() else None
                    ),
                }
            )
```

- [ ] **Step 5: Run tests to verify they pass**

```
pytest tests/test_taxonomy_seniority.py -v
```
Expected: 2 passed

- [ ] **Step 6: Persist `seniority_rank` on new synthetic levels**

In `apps/AI/app/services/taxonomy/synthetic_level_writer.py`, change `_write_level` to accept and store it:

```python
async def _write_level(
    conn: Any,
    *,
    level_id: str,
    track_id: str,
    ordinal: int,
    canonical_title: str,
    seniority_rank: int | None = None,
) -> None:
    await conn.execute(
        """
        INSERT INTO role_levels (
            level_id, track_id, ordinal, canonical_title, is_synthetic, seniority_rank
        )
        VALUES ($1, $2, $3, $4, true, $5)
        ON CONFLICT (level_id) DO NOTHING
        """,
        level_id,
        track_id,
        ordinal,
        canonical_title,
        seniority_rank,
    )
```

At the call site around line 340, pass the LLM's hint so new levels never depend on the JSON recovery path:

```python
        await _write_level(
            conn,
            level_id=level_id,
            track_id=track_id,
            ordinal=ordinal,
            canonical_title=synthesized.canonical_title,
            seniority_rank=synthesized.ordinal_hint,
        )
```

Read the surrounding lines first — keep whatever other keyword arguments the existing call passes.

- [ ] **Step 7: Write the migration**

Create `infra/sql/014_role_level_seniority_rank.sql`:

```sql
-- Seniority, separate from `ordinal`. For synthetic levels `ordinal` is only an
-- allocation counter (synthetic_level_writer._allocate_ordinal), so reading it
-- as seniority misorders every LLM-synthesized ladder.
--
-- ordinal_hint is not a column: role_level_synthesis stores the whole validated
-- LLM response in raw_response JSONB, so this recovers seniority for every
-- already-synthesized level with no re-synthesis and no LLM spend.
-- Apply after 013.

ALTER TABLE role_levels
  ADD COLUMN IF NOT EXISTS seniority_rank INTEGER;

-- Curated levels: ordinal already is seniority.
UPDATE role_levels
   SET seniority_rank = ordinal
 WHERE COALESCE(is_synthetic, false) = false
   AND seniority_rank IS NULL;

-- Synthetic levels: recover the hint the LLM already produced.
UPDATE role_levels l
   SET seniority_rank = (s.raw_response ->> 'ordinal_hint')::int
  FROM role_level_synthesis s
 WHERE l.level_id = s.level_id
   AND COALESCE(l.is_synthetic, false) = true
   AND l.seniority_rank IS NULL
   AND s.raw_response ? 'ordinal_hint'
   AND (s.raw_response ->> 'ordinal_hint') ~ '^[0-9]+$';

-- Rows left NULL predate ordinal_hint or came from an older prompt_version.
-- They are treated as unknown seniority, never as ordinal. Report the count:
--   SELECT count(*) FROM role_levels WHERE seniority_rank IS NULL;
```

- [ ] **Step 8: Run the full suite**

```
pytest -q -p no:randomly
```
Expected: `9 failed, 643 passed` (639 baseline + 1 from Task 1 + 3 here)

- [ ] **Step 9: Commit**

```bash
git add infra/sql/014_role_level_seniority_rank.sql apps/AI/app/services/taxonomy/types.py apps/AI/app/services/taxonomy/loader.py apps/AI/app/services/taxonomy/synthetic_level_writer.py apps/AI/tests/test_taxonomy_seniority.py
git commit -m "feat(taxonomy): add role_levels.seniority_rank distinct from ordinal"
```

---

## Task 3: Migrate seniority readers off `ordinal`

**Why:** Task 2 added the field; nothing reads it yet. Until this lands, the overshoot ceiling shipped in `e6d789e` is unsound for every synthetic ladder.

**Files:**
- Modify: `apps/AI/app/services/movement_classify.py`
- Modify: `apps/AI/app/services/aspiration_realism.py:320-327`
- Modify: `apps/AI/app/services/query_normalize.py:79-82`
- Test: `apps/AI/tests/test_movement_classify.py`

**Interfaces:**
- Consumes: `LevelRecord.seniority_rank` (Task 2), `LevelRecord.ladder_kind` (Task 1).
- Produces: `movement_classify.level_seniority(level) -> int | None` — the single accessor every seniority comparison must use. S3 and S5 depend on it.

- [ ] **Step 1: Write the failing test**

Add to `apps/AI/tests/test_movement_classify.py`:

```python
def test_synthetic_ladder_uses_seniority_not_insertion_order() -> None:
    """Regression for the live marketing bug.

    On a synthetic track, `ordinal` records synthesis order. CMO synthesized
    first holds ordinal 1 while Marketing Manager holds ordinal 2 -- so reading
    ordinal as seniority classifies Analyst -> Manager as a *downward* move and
    lets the CMO row through the overshoot ceiling.
    """
    from app.services.taxonomy.types import LevelRecord, ResolvedRoles, TrackRecord

    track = TrackRecord(
        track_id="marketing_mgmt",
        display_name="Marketing Management",
        function="Marketing",
        is_synthetic=True,
        ladder_kind="management",
    )

    def lvl(level_id: str, ordinal: int, rank: int, title: str) -> LevelRecord:
        return LevelRecord(
            level_id=level_id,
            track_id="marketing_mgmt",
            ordinal=ordinal,
            canonical_title=title,
            track=track,
            is_synthetic=True,
            seniority_rank=rank,
        )

    # Insertion order (ordinal) deliberately contradicts seniority.
    cmo = lvl("marketing_mgmt.cmo", 1, 5, "Chief Marketing Officer")
    analyst = lvl("marketing_mgmt.analyst", 2, 2, "Marketing Analyst")
    manager = lvl("marketing_mgmt.manager", 3, 3, "Marketing Manager")

    roles = ResolvedRoles(start=analyst, target=manager)
    assert classify_movement(analyst, manager) == Movement.VERTICAL

    candidates = [
        make_trajectory_item(
            trajectory_id="t_manager",
            title="Marketing Analyst to Marketing Manager",
            start_title="Marketing Analyst",
            target_title="Marketing Manager",
            document={
                "start_level_id": "marketing_mgmt.analyst",
                "target_level_id": "marketing_mgmt.manager",
            },
        ),
        make_trajectory_item(
            trajectory_id="t_cmo",
            title="Marketing Analyst to Chief Marketing Officer",
            start_title="Marketing Analyst",
            target_title="Chief Marketing Officer",
            document={
                "start_level_id": "marketing_mgmt.analyst",
                "target_level_id": "marketing_mgmt.cmo",
            },
        ),
    ]

    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: {
            "marketing_mgmt.cmo": cmo,
            "marketing_mgmt.analyst": analyst,
            "marketing_mgmt.manager": manager,
        }.get(lid),
    ):
        ids = [
            c.trajectory_id
            for c in filter_catalog_by_movement(candidates, Movement.VERTICAL, roles)
        ]

    assert "t_manager" in ids
    assert "t_cmo" not in ids
```

Add to that file's imports:

```python
from unittest.mock import patch
```

- [ ] **Step 2: Run test to verify it fails**

```
pytest tests/test_movement_classify.py::test_synthetic_ladder_uses_seniority_not_insertion_order -v
```
Expected: FAIL — `t_cmo` is present, because `cmo.ordinal` (1) is below `manager.ordinal` (3) so the overshoot ceiling never triggers.

- [ ] **Step 3: Add the accessor and migrate every comparison**

In `apps/AI/app/services/movement_classify.py`, add near the top after the logger:

```python
def level_seniority(level: LevelRecord | None) -> int | None:
    """Seniority for comparison, or None when unknown.

    The single accessor for seniority. Never read ``LevelRecord.ordinal`` for
    this: for synthetic levels it is an allocation counter assigned in synthesis
    insertion order (synthetic_level_writer._allocate_ordinal), so comparing it
    misorders every LLM-synthesized ladder.
    """
    if level is None:
        return None
    return level.seniority_rank
```

Replace the ordinal helpers with seniority equivalents in the same file:

```python
def _catalog_start_seniority(item: TrajectorySearchItem) -> Optional[int]:
    doc = item.document or {}
    lid = doc.get("start_level_id")
    if lid:
        lv = get_level_by_id(str(lid))
        if lv:
            return level_seniority(lv)
    return level_seniority(lookup_level_from_item_start(item))


def _catalog_target_seniority(item: TrajectorySearchItem) -> Optional[int]:
    doc = item.document or {}
    lid = doc.get("target_level_id")
    if lid:
        lv = get_level_by_id(str(lid))
        if lv:
            return level_seniority(lv)
    return level_seniority(lookup_level_from_item_target(item))
```

Update `classify_movement` to compare seniority, falling back to VERTICAL rather than UNKNOWN when seniority is unknown (UNKNOWN disables all filtering — see RC2):

```python
def classify_movement(
    start: LevelRecord | None,
    target: LevelRecord | None,
) -> Movement:
    if start is None or target is None:
        return Movement.UNKNOWN
    if start.track_id != target.track_id:
        return Movement.HORIZONTAL
    s_rank = level_seniority(start)
    t_rank = level_seniority(target)
    if s_rank is None or t_rank is None:
        # Same ladder, unknown seniority: treat as forward movement so the
        # identity checks in filter_vertical still run. Returning UNKNOWN would
        # switch off every filter (filter_catalog_by_movement short-circuits).
        return Movement.VERTICAL
    if t_rank > s_rank:
        return Movement.VERTICAL
    if t_rank == s_rank:
        return Movement.LATERAL
    return Movement.UNKNOWN
```

Update `target_overshoot_levels`:

```python
def target_overshoot_levels(
    item: TrajectorySearchItem,
    target: LevelRecord | None,
) -> int:
    """How many seniority ranks the item's target sits ABOVE the stated target.

    0 when at/below the ask, or when either side's seniority is unknown -- an
    unresolved level must not be punished as if it were an overshoot.
    """
    target_rank = level_seniority(target)
    if target_rank is None:
        return 0
    cat_rank = _catalog_target_seniority(item)
    if cat_rank is None:
        return 0
    return max(0, cat_rank - target_rank)
```

Update `filter_vertical` to compare seniority, and to require exact target identity when the target's seniority is unknown (design D11):

```python
def filter_vertical(
    candidates: List[TrajectorySearchItem],
    start: LevelRecord,
    target: LevelRecord,
) -> List[TrajectorySearchItem]:
    """Keep same-track paths that land AT the Riser's stated target.

    Returns ``[]`` when nothing qualifies. It used to ``return out or
    candidates``, which handed back the whole unfiltered pool the moment the
    catalog had no row for the ask.
    """
    max_overshoot = int(get_settings().trajectory_max_target_overshoot_levels)
    target_rank = level_seniority(target)
    start_rank = level_seniority(start)
    out: List[TrajectorySearchItem] = []
    for item in candidates:
        cat_track = _catalog_target_track(item)
        if cat_track and cat_track != start.track_id:
            continue
        if target_rank is None:
            # Unknown seniority degrades to exact-target-identity only:
            # strictly narrower, never wrong. Never fall back to `ordinal`.
            doc = item.document or {}
            if str(doc.get("target_level_id") or "") != target.level_id:
                continue
            out.append(item)
            continue
        cat_start = _catalog_start_seniority(item)
        cat_target = _catalog_target_seniority(item)
        if cat_start is not None and start_rank is not None and cat_start > start_rank:
            continue
        if cat_target is not None and cat_target < target_rank:
            continue
        if target_overshoot_levels(item, target) > max_overshoot:
            continue
        out.append(item)
    return out
```

Update `filter_lateral` to use seniority:

```python
def filter_lateral(
    candidates: List[TrajectorySearchItem],
    start: LevelRecord,
) -> List[TrajectorySearchItem]:
    """Keep same-track, same-seniority paths. ``[]`` when none do."""
    start_rank = level_seniority(start)
    out: List[TrajectorySearchItem] = []
    for item in candidates:
        cat_track = _catalog_target_track(item)
        if cat_track != start.track_id:
            continue
        cat_rank = _catalog_target_seniority(item)
        if cat_rank is None or cat_rank == start_rank:
            out.append(item)
    return out
```

Update `vertical_exact_target_boost`'s ordinal comparison in the same file:

```python
    cat_rank = _catalog_target_seniority(item)
    target_rank = level_seniority(target)
    if cat_rank is not None and target_rank is not None and cat_rank == target_rank:
        return 3.0
    return 0.0
```

- [ ] **Step 4: Migrate the two readers outside `movement_classify`**

`apps/AI/app/services/aspiration_realism.py:325` — inside `_is_reverse_transition`:

```python
    if start.track_id == target.track_id:
        s_rank, t_rank = start.seniority_rank, target.seniority_rank
        if s_rank is not None and t_rank is not None and t_rank < s_rank:
            return True
    return False
```

`apps/AI/app/services/query_normalize.py:80`:

```python
        junior_ic = start_lv.seniority_rank is not None and start_lv.seniority_rank <= 1
```

- [ ] **Step 5: Run the new test to verify it passes**

```
pytest tests/test_movement_classify.py -v
```
Expected: all pass, including `test_synthetic_ladder_uses_seniority_not_insertion_order`

- [ ] **Step 6: Confirm no seniority reads of `ordinal` remain**

```
grep -rn "\.ordinal" apps/AI/app/services --include=*.py
```
Expected matches only in: `taxonomy/loader.py` (sorting and payload construction), `taxonomy/role_resolution.py` (`_level_in_track_by_ordinal`, `_yoe_bonus` — track-local placement, not cross-level seniority), and `taxonomy/synthetic_level_writer.py` (`_allocate_ordinal`). Any match in `movement_classify.py`, `aspiration_realism.py` or `query_normalize.py` is a miss — fix it.

- [ ] **Step 7: Run the full suite**

```
pytest -q -p no:randomly
```
Expected: `9 failed, 644 passed`

- [ ] **Step 8: Commit**

```bash
git add apps/AI/app/services/movement_classify.py apps/AI/app/services/aspiration_realism.py apps/AI/app/services/query_normalize.py apps/AI/tests/test_movement_classify.py
git commit -m "fix(trajectory): compare seniority_rank, never synthesis-order ordinal"
```

---

## Task 4: Read the catalog level-id columns

**Why:** `career_trajectories.start_level_id` / `target_level_id` exist and are indexed (including a composite index, `008_taxonomy_and_trajectory_skill_links.sql:144`), and `pg_schema.career_trajectories_has_level_ids` already probes for them — but `trajectory_retrieval.py` never selects them. Level ids are read only from `document` JSONB, so any row whose document lacks them falls to fuzzy title lookup, which returns `None` outside the taxonomy and silently disables all level logic for that row.

**Files:**
- Modify: `apps/AI/app/schemas.py:13-34`
- Modify: `apps/AI/app/services/trajectory_retrieval.py`
- Modify: `apps/AI/app/services/movement_classify.py`
- Modify: `apps/AI/tests/conftest.py:28-60`
- Test: `apps/AI/tests/test_trajectory_retrieval.py`

**Interfaces:**
- Consumes: `pg_schema.career_trajectories_has_level_ids(conn) -> bool` (already exists).
- Produces: `TrajectorySearchItem.start_level_id` / `.target_level_id` (`Optional[str]`). S5's identity join reads these.

- [ ] **Step 1: Write the failing test**

Add to `apps/AI/tests/test_trajectory_retrieval.py`:

```python
def test_item_prefers_level_id_column_over_document() -> None:
    """The column is authoritative; the document copy can be stale."""
    from tests.conftest import make_trajectory_item

    item = make_trajectory_item(
        trajectory_id="t1",
        title="A to B",
        start_title="A",
        target_title="B",
        start_level_id="track.a",
        target_level_id="track.b",
        document={"target_level_id": "track.STALE"},
    )
    assert item.target_level_id == "track.b"
    assert item.start_level_id == "track.a"
```

- [ ] **Step 2: Run test to verify it fails**

```
pytest tests/test_trajectory_retrieval.py::test_item_prefers_level_id_column_over_document -v
```
Expected: FAIL — `make_trajectory_item() got an unexpected keyword argument 'start_level_id'`

- [ ] **Step 3: Add the fields to the schema**

In `apps/AI/app/schemas.py`, add to `TrajectorySearchItem` after `target_title`:

```python
    start_level_id: Optional[str] = None
    target_level_id: Optional[str] = None
```

- [ ] **Step 4: Extend the test factory**

In `apps/AI/tests/conftest.py`, add two keyword arguments to `make_trajectory_item` and pass them through:

```python
def make_trajectory_item(
    *,
    trajectory_id: str,
    title: str,
    start_title: Optional[str] = None,
    target_title: Optional[str] = None,
    start_aliases: Optional[List[str]] = None,
    target_aliases: Optional[List[str]] = None,
    industry: Optional[str] = "Information Technology",
    rank: float = 50.0,
    start_level_id: Optional[str] = None,
    target_level_id: Optional[str] = None,
    document: Optional[dict[str, Any]] = None,
) -> TrajectorySearchItem:
```

and inside the `TrajectorySearchItem(...)` construction add:

```python
        start_level_id=start_level_id,
        target_level_id=target_level_id,
```

- [ ] **Step 5: Run test to verify it passes**

```
pytest tests/test_trajectory_retrieval.py::test_item_prefers_level_id_column_over_document -v
```
Expected: PASS

- [ ] **Step 6: Select the columns in retrieval**

In `apps/AI/app/services/trajectory_retrieval.py`, import the probe:

```python
from .pg_schema import career_trajectories_has_is_generated, career_trajectories_has_level_ids
```

In `fetch_trajectories_by_ids`, `fetch_generated_by_rag_fingerprint`, `fetch_generated_by_profile_fingerprint` and `fetch_trajectory_search`, add a guarded selection alongside the existing `gen_sel` pattern:

```python
    has_lvl = await career_trajectories_has_level_ids(conn)
    lvl_sel = ", start_level_id, target_level_id" if has_lvl else ""
```

Append `{lvl_sel}` to each SELECT list immediately after `{gen_sel}`.

In `trajectory_item_from_row`, read them defensively — the row will not carry the keys when the probe is False:

```python
    keys = r.keys()
    return TrajectorySearchItem(
        trajectory_id=r["trajectory_id"],
        title=r["title"],
        subtitle=r["subtitle"],
        start_title=r["start_title"],
        target_title=r["target_title"],
        start_level_id=(str(r["start_level_id"]) if "start_level_id" in keys and r["start_level_id"] else None),
        target_level_id=(str(r["target_level_id"]) if "target_level_id" in keys and r["target_level_id"] else None),
        ...
    )
```

Apply the identical two lines to the inline `TrajectorySearchItem(...)` construction inside `fetch_trajectory_search` (it does not go through `trajectory_item_from_row`).

- [ ] **Step 7: Prefer the column in the seniority helpers**

In `apps/AI/app/services/movement_classify.py`, update both helpers from Task 3 to read the column first, then the document, then fuzzy — and count fuzzy fallbacks so backfill coverage is measurable:

```python
def _catalog_start_seniority(item: TrajectorySearchItem) -> Optional[int]:
    lid = item.start_level_id or (item.document or {}).get("start_level_id")
    if lid:
        lv = get_level_by_id(str(lid))
        if lv:
            return level_seniority(lv)
    fuzzy = lookup_level_from_item_start(item)
    if fuzzy is not None:
        emit_json(log, logging.DEBUG, "movement.level_from_fuzzy_title", leg="start")
    return level_seniority(fuzzy)


def _catalog_target_seniority(item: TrajectorySearchItem) -> Optional[int]:
    lid = item.target_level_id or (item.document or {}).get("target_level_id")
    if lid:
        lv = get_level_by_id(str(lid))
        if lv:
            return level_seniority(lv)
    fuzzy = lookup_level_from_item_target(item)
    if fuzzy is not None:
        emit_json(log, logging.DEBUG, "movement.level_from_fuzzy_title", leg="target")
    return level_seniority(fuzzy)
```

Apply the same column-first precedence in `_catalog_target_track` and in `filter_vertical`'s exact-identity branch, replacing `(item.document or {}).get("target_level_id")` with `item.target_level_id or (item.document or {}).get("target_level_id")`.

- [ ] **Step 8: Run the full suite**

```
pytest -q -p no:randomly
```
Expected: `9 failed, 645 passed`

- [ ] **Step 9: Commit**

```bash
git add apps/AI/app/schemas.py apps/AI/app/services/trajectory_retrieval.py apps/AI/app/services/movement_classify.py apps/AI/tests/conftest.py apps/AI/tests/test_trajectory_retrieval.py
git commit -m "feat(trajectory): read start/target level id columns in retrieval"
```

---

## Task 5: Backfill catalog level ids

**Why:** Curated rows carry no level ids at all (0 of 5 in `sample_trajectories.json`). Task 4 reads the columns; this populates them.

**Files:**
- Create: `apps/AI/scripts/backfill_trajectory_level_ids.py`
- Test: `apps/AI/tests/test_backfill_trajectory_level_ids.py` *(create)*

**Interfaces:**
- Produces: `resolve_row_level_ids(start_title, target_title) -> tuple[str | None, str | None]` — pure, testable without a database.

- [ ] **Step 1: Write the failing test**

Create `apps/AI/tests/test_backfill_trajectory_level_ids.py`:

```python
"""Level-id resolution for the catalog backfill."""

from __future__ import annotations

from app.services.taxonomy.loader import load_taxonomy_from_json
from scripts.backfill_trajectory_level_ids import resolve_row_level_ids


def test_resolves_known_titles_to_level_ids() -> None:
    load_taxonomy_from_json()
    start, target = resolve_row_level_ids("SDE-1", "Staff Engineer")
    assert start == "product_ic_eng.sde_1"
    assert target == "product_ic_eng.sde_3"


def test_unresolvable_titles_return_none_rather_than_guessing() -> None:
    load_taxonomy_from_json()
    start, target = resolve_row_level_ids("Chief Banana Officer", "Head of Bananas")
    assert start is None
    assert target is None
```

- [ ] **Step 2: Run tests to verify they fail**

```
pytest tests/test_backfill_trajectory_level_ids.py -v
```
Expected: FAIL — `ModuleNotFoundError: No module named 'scripts.backfill_trajectory_level_ids'`

- [ ] **Step 3: Write the script**

Create `apps/AI/scripts/backfill_trajectory_level_ids.py`:

```python
"""Backfill career_trajectories.start_level_id / target_level_id from titles.

Resolution only -- never guesses. A title the taxonomy does not know stays NULL
and is reported, so the gap is visible rather than papered over with a wrong
level that would then pass the identity join silently.

Usage:
    python -m scripts.backfill_trajectory_level_ids           # report only
    python -m scripts.backfill_trajectory_level_ids --apply   # write
"""

from __future__ import annotations

import argparse
import asyncio
import logging
from typing import Optional, Tuple

from app.db import get_pool
from app.services.taxonomy.loader import load_taxonomy, lookup_level

log = logging.getLogger("scripts.backfill_trajectory_level_ids")


def resolve_row_level_ids(
    start_title: Optional[str],
    target_title: Optional[str],
) -> Tuple[Optional[str], Optional[str]]:
    """Resolve a catalog row's titles to level ids. None where unknown."""
    start = lookup_level((start_title or "").strip()) if start_title else None
    target = lookup_level((target_title or "").strip()) if target_title else None
    return (
        start.level_id if start is not None else None,
        target.level_id if target is not None else None,
    )


async def run(apply: bool) -> int:
    pool = await get_pool()
    async with pool.acquire() as conn:
        await load_taxonomy(conn)
        rows = await conn.fetch(
            """
            SELECT trajectory_id, start_title, target_title,
                   start_level_id, target_level_id
              FROM career_trajectories
             WHERE start_level_id IS NULL OR target_level_id IS NULL
            """
        )
        resolved = 0
        partial = 0
        unresolved: list[str] = []
        for r in rows:
            start_id, target_id = resolve_row_level_ids(
                r["start_title"], r["target_title"]
            )
            start_id = start_id or r["start_level_id"]
            target_id = target_id or r["target_level_id"]
            if start_id and target_id:
                resolved += 1
            elif start_id or target_id:
                partial += 1
            else:
                unresolved.append(str(r["trajectory_id"]))
                continue
            if apply:
                await conn.execute(
                    """
                    UPDATE career_trajectories
                       SET start_level_id = COALESCE($2, start_level_id),
                           target_level_id = COALESCE($3, target_level_id)
                     WHERE trajectory_id = $1
                    """,
                    r["trajectory_id"],
                    start_id,
                    target_id,
                )
        print(f"candidates      : {len(rows)}")
        print(f"both legs       : {resolved}")
        print(f"one leg only    : {partial}")
        print(f"neither leg     : {len(unresolved)}")
        if unresolved:
            print("unresolved trajectory_ids (first 50):")
            for tid in unresolved[:50]:
                print(f"  {tid}")
        print("APPLIED" if apply else "DRY RUN — re-run with --apply to write")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="write changes")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    return asyncio.run(run(args.apply))


if __name__ == "__main__":
    raise SystemExit(main())
```

- [ ] **Step 4: Ensure `scripts` is importable as a package**

Create an empty `apps/AI/scripts/__init__.py` if the directory has none:

```bash
ls apps/AI/scripts/__init__.py || touch apps/AI/scripts/__init__.py
```

- [ ] **Step 5: Run tests to verify they pass**

```
pytest tests/test_backfill_trajectory_level_ids.py -v
```
Expected: 2 passed

If `test_resolves_known_titles_to_level_ids` fails on the target assertion, print what `lookup_level("Staff Engineer")` returns and align the expected `level_id` with the shipped `apps/AI/taxonomy/v1/taxonomy.json` — do not change the production code to match a guess.

- [ ] **Step 6: Run the full suite**

```
pytest -q -p no:randomly
```
Expected: `9 failed, 647 passed`

- [ ] **Step 7: Commit**

```bash
git add apps/AI/scripts/backfill_trajectory_level_ids.py apps/AI/scripts/__init__.py apps/AI/tests/test_backfill_trajectory_level_ids.py
git commit -m "feat(trajectory): add catalog level-id backfill script"
```

---

## Task 6: Repair the role-resolution input hash and thread proficiency

**Why:** Two independent defects make `resolve_roles_for_cached_profile` return `None` on **every** request, so the cache is permanently cold and every BFF call does a full resolution:

1. Python serialises with `json.dumps(..., sort_keys=True)`; Node uses `JSON.stringify` on an object literal, which preserves **insertion order**. The two byte strings differ, so the SHA-256 digests never match.
2. Python hardcodes `"skillProficiency": {}` while Node passes `input.skillProficiency`.

Verified by computing both for identical input:
```
python: {"currentRole":...,"industry":...,"professionalFunction":...,"resolveTarget":...,"skillKeys":...
node:   {"currentRole":...,"targetRole":...,"skillKeys":...,"skillProficiency":...,"yearsExperience":...
python hash f937ad58801670e7  !=  node hash 42d16c9d3bfae988
```
Because the hit rate is currently zero, adding proficiency to the key cannot reduce it.

**Files:**
- Modify: `apps/AI/app/services/taxonomy/profile_resolution_cache.py`
- Modify: `apps/AI/app/services/bff_trajectory_catalog.py:261-282`
- Test: `apps/AI/tests/test_profile_resolution_cache.py` *(create)*

**Interfaces:**
- Consumes: `resolve_profile_roles(..., skill_proficiency=...)` — already accepts it (`role_resolution.py:606`).
- Produces: `compute_profile_input_hash(..., skill_proficiency: Mapping[str, int] | None = None)`; `resolve_roles_with_cache(..., skill_proficiency: Mapping[str, int] | None = None)`.

- [ ] **Step 1: Write the failing test**

Create `apps/AI/tests/test_profile_resolution_cache.py`:

```python
"""The Python hash must reproduce Node's computeRoleResolutionInputHash byte for byte."""

from __future__ import annotations

import hashlib
import json

from app.services.taxonomy.profile_resolution_cache import compute_profile_input_hash


def _node_hash(
    current_role: str,
    target_role: str,
    skill_keys: list[str],
    skill_proficiency: dict,
    years_experience: int | None,
    resolve_target: bool,
    industry: str,
    professional_function: str,
) -> str:
    """Reimplements apps/backend/src/services/role-resolution.utils.ts.

    JSON.stringify serialises an object literal in insertion order and does not
    sort keys, so the key order below is part of the contract.
    """
    ordered = [
        ("currentRole", current_role.strip().lower()),
        ("targetRole", target_role.strip().lower()),
        ("skillKeys", sorted(skill_keys)),
        ("skillProficiency", skill_proficiency),
        ("yearsExperience", years_experience),
        ("resolveTarget", resolve_target),
        ("industry", industry.strip().lower()),
        ("professionalFunction", professional_function.strip().lower()),
    ]
    raw = (
        "{"
        + ",".join(
            json.dumps(k) + ":" + json.dumps(v, separators=(",", ":"))
            for k, v in ordered
        )
        + "}"
    )
    return hashlib.sha256(raw.encode()).hexdigest()[:16]


def test_hash_matches_node_with_empty_proficiency() -> None:
    args = dict(
        current_role="Senior Software Engineer",
        target_role="Staff Engineer",
        skill_keys=["system_design", "python"],
        years_experience=6,
        resolve_target=True,
        industry="Information Technology",
        professional_function="Engineering",
    )
    assert compute_profile_input_hash(skill_proficiency={}, **args) == _node_hash(
        skill_proficiency={}, **args
    )


def test_hash_matches_node_with_real_proficiency() -> None:
    args = dict(
        current_role="Senior Software Engineer",
        target_role="Staff Engineer",
        skill_keys=["system_design", "python"],
        years_experience=6,
        resolve_target=True,
        industry="Information Technology",
        professional_function="Engineering",
    )
    prof = {"python": 2, "system_design": 3}
    assert compute_profile_input_hash(skill_proficiency=prof, **args) == _node_hash(
        skill_proficiency=prof, **args
    )


def test_proficiency_changes_the_hash() -> None:
    args = dict(
        current_role="Senior Software Engineer",
        target_role="Staff Engineer",
        skill_keys=["python"],
        years_experience=6,
        resolve_target=True,
        industry="",
        professional_function="",
    )
    a = compute_profile_input_hash(skill_proficiency={"python": 1}, **args)
    b = compute_profile_input_hash(skill_proficiency={"python": 3}, **args)
    assert a != b
```

- [ ] **Step 2: Run tests to verify they fail**

```
pytest tests/test_profile_resolution_cache.py -v
```
Expected: FAIL — `TypeError: compute_profile_input_hash() got an unexpected keyword argument 'skill_proficiency'`

- [ ] **Step 3: Fix the hash**

Replace `compute_profile_input_hash` in `apps/AI/app/services/taxonomy/profile_resolution_cache.py`:

```python
def compute_profile_input_hash(
    *,
    current_role: str,
    target_role: str,
    skill_keys: list[str],
    years_experience: int | None,
    resolve_target: bool,
    industry: str = "",
    professional_function: str = "",
    skill_proficiency: Mapping[str, int] | None = None,
) -> str:
    """Mirror Node ``computeRoleResolutionInputHash`` for cache validation.

    Node builds the payload with ``JSON.stringify`` over an object literal,
    which serialises in **insertion order** and does not sort keys. Python's
    ``sort_keys=True`` produced a different byte string, so the two digests
    never matched and the cache never hit. The key order below is therefore part
    of the cross-service contract -- changing it invalidates every cached
    resolution, and must be changed on both sides together.
    """
    ordered = [
        ("currentRole", (current_role or "").strip().lower()),
        ("targetRole", (target_role or "").strip().lower()),
        ("skillKeys", sorted(skill_keys)),
        ("skillProficiency", dict(skill_proficiency or {})),
        ("yearsExperience", years_experience),
        ("resolveTarget", resolve_target),
        ("industry", (industry or "").strip().lower()),
        ("professionalFunction", (professional_function or "").strip().lower()),
    ]
    raw = (
        "{"
        + ",".join(
            json.dumps(k) + ":" + json.dumps(v, separators=(",", ":"))
            for k, v in ordered
        )
        + "}"
    )
    return hashlib.sha256(raw.encode()).hexdigest()[:16]
```

Add `Mapping` to that module's typing import:

```python
from typing import Any, Mapping, Optional
```

- [ ] **Step 4: Run tests to verify they pass**

```
pytest tests/test_profile_resolution_cache.py -v
```
Expected: 3 passed

- [ ] **Step 5: Thread proficiency through the cache and resolver**

In the same file, add the parameter to both entry points and pass it on.

`resolve_roles_for_cached_profile` — add the keyword and include it in the hash it validates:

```python
def resolve_roles_for_cached_profile(
    profile: Mapping[str, Any],
    *,
    skill_keys: tuple[str, ...],
    years_experience: int | None,
    resolve_target: bool = True,
    skill_proficiency: Mapping[str, int] | None = None,
) -> ResolvedRoles | None:
```

```python
    expected_hash = compute_profile_input_hash(
        current_role=current_role,
        target_role=target_role,
        skill_keys=list(skill_keys),
        years_experience=years_experience,
        resolve_target=resolve_target,
        industry=industry,
        professional_function=prof_fn,
        skill_proficiency=skill_proficiency,
    )
```

`resolve_roles_with_cache`:

```python
def resolve_roles_with_cache(
    profile: Mapping[str, Any],
    *,
    skill_keys: tuple[str, ...],
    years_experience: int | None,
    resolve_target: bool = True,
    skill_proficiency: Mapping[str, int] | None = None,
) -> ResolvedRoles:
    cached = resolve_roles_for_cached_profile(
        profile,
        skill_keys=skill_keys,
        years_experience=years_experience,
        resolve_target=resolve_target,
        skill_proficiency=skill_proficiency,
    )
    if cached is not None:
        return cached
    return resolve_profile_roles(
        str(profile.get("current_role") or ""),
        str(profile.get("target_role") or "") if resolve_target else "",
        skill_keys=skill_keys,
        years_experience=years_experience,
        skill_proficiency=skill_proficiency,
        industry=str(profile.get("industry") or "") or None,
        professional_function=str(
            profile.get("professional_function") or profile.get("function") or ""
        )
        or None,
    )
```

- [ ] **Step 6: Pass proficiency from the BFF profile**

In `apps/AI/app/services/bff_trajectory_catalog.py`, in `resolve_roles_for_profile`, add the argument to the call:

```python
    return resolve_roles_with_cache(
        body,
        skill_keys=profile.skills,
        years_experience=years,
        resolve_target=True,
        skill_proficiency=profile.skill_proficiency,
    )
```

- [ ] **Step 7: Write the threading test**

Add to `apps/AI/tests/test_profile_resolution_cache.py`:

```python
def test_bff_profile_passes_proficiency_into_resolution() -> None:
    """ProfileFields.skill_proficiency is parsed from the request; it must reach
    the resolver, not be dropped on the floor."""
    from unittest.mock import patch

    from app.services.bff_trajectory_catalog import ProfileFields, resolve_roles_for_profile

    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Staff Engineer",
        skills=("python",),
        skill_proficiency={"python": 3},
    )
    with patch(
        "app.services.taxonomy.profile_resolution_cache.resolve_profile_roles"
    ) as mock_resolve:
        resolve_roles_for_profile(profile)
    assert mock_resolve.call_args.kwargs["skill_proficiency"] == {"python": 3}
```

- [ ] **Step 8: Run tests to verify they pass**

```
pytest tests/test_profile_resolution_cache.py -v
```
Expected: 4 passed

- [ ] **Step 9: Run the full suite**

```
pytest -q -p no:randomly
```
Expected: `9 failed, 651 passed`

- [ ] **Step 10: Commit**

```bash
git add apps/AI/app/services/taxonomy/profile_resolution_cache.py apps/AI/app/services/bff_trajectory_catalog.py apps/AI/tests/test_profile_resolution_cache.py
git commit -m "fix(taxonomy): match Node input hash byte-for-byte and thread proficiency"
```

---

## Definition of done

- [ ] All six tasks committed on `ai-hotfix`.
- [ ] `pytest -q -p no:randomly` reports **9 failed** (unchanged) and 651 passed.
- [ ] `grep -rn "is_management_track" apps/AI` returns nothing.
- [ ] `grep -rn "\.ordinal" apps/AI/app/services` matches only `taxonomy/loader.py`, `taxonomy/role_resolution.py` and `taxonomy/synthetic_level_writer.py`.
- [ ] Migrations `013` and `014` apply cleanly to a database that has run `012`, and re-apply as no-ops.
- [ ] `python -m scripts.backfill_trajectory_level_ids` (dry run) reports counts without writing.

## Not in this slice

S3 (match tiers, horizontal seniority bound), S5 (identity join, generation hygiene), S6 (fit rerank), S7 (card composition), S8 (vector + LLM resolution, `MatchContext`), S9 (reflexion rewire), S10 (Reality Check nearer goal). See `docs/trajectory-matching-design.md` §8.

**Deferred with a dependency:** migrations 013 and 014 cannot be verified against a real database from the dev machine — `DATABASE_URL` times out and the target has not been confirmed as non-production (design §7.4). Both migrations must be applied and checked before the matching slice begins, since S3 and S5 read `seniority_rank` on live data.
