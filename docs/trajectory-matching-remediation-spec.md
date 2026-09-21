# Trajectory matching remediation — spec

**Status:** Spec (not yet implemented)
**Branch:** `ai-hotfix`
**Related:** [Data model: skills, roles & trajectories](./data-model-skills-roles-trajectories.md), [improvements.md](./improvements.md)
**Prior work:** commit `e6d789e` — overshoot ceiling, movement-filter empty-return, retrieval-rank placeholder

---

## Context

The intended flow is:

1. Resolve current role from skills + proficiency (with fuzzy/description support)
2. Resolve target role (fuzzy / semantic)
3. Resolve levels, proficiency-aware
4. Match trajectories **role → role + level**, with a seniority buffer
5. No match → LLM-generate → persist

Step 4 today is *text-retrieve-then-filter*: both ends are resolved to `level_id`, that
result is reduced to a veto plus a +5 boost, and ranking is `rapidfuzz.WRatio` on title
strings. Identity is resolved, discarded, then re-derived from text.

This spec covers the six changes needed to make the implementation match the flow.
S1 and S2a are correctness preconditions — items after them are unsound until they land.

| ID | Change | Blocks |
|----|--------|--------|
| S1 | Make `ordinal` mean seniority for synthetic levels | S2, S3, S5 |
| S2a | Backfill `start_level_id` / `target_level_id`; read the columns | S5 |
| S2b | Thread `skill_proficiency` into role resolution | — |
| S3 | Bound `filter_horizontal`; rank exact level above track match | — |
| S4 | Replace `is_management_track` with a track `ladder_kind` attribute | — |
| S5 | Level-indexed retrieval leg (removes the double-resolve) | — |

---

## S1 — `ordinal` must mean seniority

### Problem

`synthetic_level_writer._allocate_ordinal` assigns `max(ordinal) + 1` per track and says so
in its own docstring: *"an allocation counter, not a seniority."* Every LLM-synthesized
level — i.e. every non-engineering role — carries an ordinal that encodes **synthesis
insertion order**.

The docstring argues this is safe because synthetic levels are excluded from the fuzzy tier
and skills ranking. That argument is incomplete: `movement_classify` also reads `ordinal`
as seniority, and synthetic levels reach it freely — by exact-alias resolution, and by
`get_level_by_id(document.target_level_id)` hydration.

Affected readers of `ordinal`-as-seniority:

- `classify_movement` — VERTICAL vs LATERAL
- `filter_vertical` — the floor, and the ceiling added in `e6d789e`
- `filter_lateral` — same-ordinal test
- `target_overshoot_levels` / `overshoot_penalty` — added in `e6d789e`
- `aspiration_realism._is_reverse_transition`
- `query_normalize` — `junior_ic = start_lv.ordinal <= 1`

Consequence: for a synthetic track, a CMO synthesized before Marketing Manager gets the
**lower** ordinal. The overshoot ceiling then drops the correct row and keeps CMO.

### Change

The correct signal already exists: `ordinal_hint` (1–5 seniority scale, LLM-produced,
validated `1..5` in `synthesis_schemas.py`). It is **not** a column — `role_level_synthesis`
stores it inside `raw_response JSONB` (`json.dumps(synthesized.model_dump())`,
`synthetic_level_writer.py:264`). It is therefore recoverable for every already-synthesized
level: **no re-synthesis and no LLM spend is required to backfill.**

Add a distinct seniority column and migrate every seniority reader to it:

```sql
ALTER TABLE role_levels
  ADD COLUMN IF NOT EXISTS seniority_rank INTEGER;

-- Curated rows: ordinal already is seniority.
UPDATE role_levels SET seniority_rank = ordinal WHERE is_synthetic = false;

-- Synthetic rows: recover the hint from the stored LLM response.
UPDATE role_levels l
   SET seniority_rank = (s.raw_response ->> 'ordinal_hint')::int
  FROM role_level_synthesis s
 WHERE l.level_id = s.level_id
   AND l.is_synthetic = true
   AND s.raw_response ? 'ordinal_hint'
   AND (s.raw_response ->> 'ordinal_hint') ~ '^[0-9]+$';
```

- `LevelRecord` gains `seniority_rank: int | None`.
- `_write_level` populates it from `SynthesizedLevel.ordinal_hint` going forward, so new
  synthesis does not depend on the JSON recovery path.
- Consider promoting `ordinal_hint` to a real column on `role_level_synthesis` in the same
  migration — the recovery expression above is fine once, but should not become the
  permanent read path.
- `ordinal` keeps its current role: a uniqueness allocation key. It must no longer be read
  as seniority anywhere.

**Verify before migrating:** rows written before `ordinal_hint` entered the schema, or by an
older `prompt_version`, may lack the key — hence the `?` guard. Report the count that falls
through; those levels get `seniority_rank = NULL` and take the unknown-seniority path below.

### Ambiguity to decide

`ordinal_hint` is 1–5; curated `ordinal` is 1–4 within a track but means something
track-local. Two levels in one synthetic track can share a `seniority_rank` — that is
expected and correct ("Junior Legal Associate" and "Legal Analyst I" are both 1). Comparisons
must therefore be `>=` / `<=` tolerant and must not assume uniqueness.

**Open question for the product owner:** when `seniority_rank` is NULL (synthesis row absent),
should the level be treated as unresolved-seniority (skip level logic, defer to S3's identity
match) or fall back to `ordinal`? Recommendation: treat as unknown and skip — falling back to
`ordinal` reintroduces exactly the bug this item fixes.

### Acceptance

- Unit: a synthetic track whose insertion order contradicts seniority (CMO written first,
  Marketing Manager second) classifies Analyst → Manager as forward movement and rejects the
  CMO row via the overshoot ceiling.
- Regression: `tests/test_role_synthesis_isolation.py` still passes unchanged.
- No call site outside `_allocate_ordinal` / uniqueness handling reads `.ordinal`.

---

## S2a — Backfill and read the level-id columns

### Problem

`career_trajectories.start_level_id` / `target_level_id` exist and are indexed — including a
composite index (`008_taxonomy_and_trajectory_skill_links.sql:144`). **`trajectory_retrieval.py`
never selects or filters on them** (zero references). Level ids are read only from the
`document` JSONB.

Curated seed rows carry no level ids at all (0 of 5 in `sample_trajectories.json`), so their
level is recovered by fuzzy `lookup_level(target_title)` — which returns `None` for any title
outside the taxonomy. When it returns `None`, all level logic silently no-ops for that row.

### Change

1. Add `start_level_id`, `target_level_id` to the `SELECT` list in `fetch_trajectory_search`
   and `fetch_trajectories_by_ids`; surface them on `TrajectorySearchItem`.
2. `_catalog_start_ordinal` / `_catalog_target_ordinal` read, in order: **column → document
   JSON → fuzzy title lookup**. Emit a counter when the fuzzy tier is reached, so coverage
   is measurable.
3. Backfill script (`scripts/backfill_trajectory_level_ids.py`): resolve `start_title` /
   `target_title` through the taxonomy resolver, write both columns, and record unresolved
   rows in an editorial table rather than guessing.
4. `trajectory_persist` already writes both columns — verify generated rows populate them and
   that the document copy stays in sync.

### Acceptance

- Backfill reports resolved/unresolved counts; unresolved rows are listed, not silently skipped.
- Retrieval returns level ids without a second query.
- Metric: share of candidates whose level came from a column vs fuzzy fallback.

---

## S2b — Thread `skill_proficiency` into role resolution

### Problem

`ProfileFields.skill_proficiency` is parsed from the request by `_parse_skill_proficiency`
(BARS 0–3) and then never passed on. `resolve_roles_with_cache` calls `resolve_profile_roles`
without it (`profile_resolution_cache.py:124-134`), so `_score_level_skills` falls to its
default:

```python
actual = prof_map.get(exp.skill_key, 2)   # every skill assumed intermediate
```

Proficiency is collected and discarded. Steps 1 and 3 of the flow both depend on it.

### Change

Thread `skill_proficiency` through `resolve_roles_for_profile` → `resolve_roles_with_cache`
→ `resolve_profile_roles` → `resolve_role_with_skills` (which already accepts the parameter).

**The cache key must include it** — `resolve_roles_for_cached_profile` currently keys on
`role_resolution_input_hash`; two profiles with identical titles/skills but different
proficiency must not share a cached resolution.

### Acceptance

- Two profiles, same skill keys, different proficiency, resolve to different levels where the
  expectations' `min_proficiency` separates them.
- Cache hit rate does not collapse (measure before/after).

---

## S3 — Role identity in the movement filters

### Problem

`filter_horizontal` applies **no seniority bound at all**:

```python
if tid and str(tid) == target.level_id:
    out.append(item); continue      # exact role identity
if cat_track == target.track_id:
    out.append(item)                # ...any role in the track, any seniority
```

Both branches append identically — **an exact role match receives no preference over a mere
track match**. For an IC→management marketing move, "Marketing Manager" and "CMO" are equally
valid answers. The overshoot ceiling added in `e6d789e` went into `filter_vertical` only, so
it does not apply here.

### Change

1. Apply the same seniority buffer in `filter_horizontal`, measured on `seniority_rank` (S1):
   reject `cat_target_seniority > target_seniority + trajectory_max_target_overshoot_levels`.
   Skip the bound when either side's `seniority_rank` is unknown.
2. Introduce a **match tier** returned alongside each surviving candidate, so identity ranks
   ahead of proximity rather than being worth a flat +5:

   | Tier | Meaning |
   |------|---------|
   | `exact_level` | `target_level_id` equals the resolved target level |
   | `same_track_within_buffer` | same track, seniority within buffer |
   | `text_only` | survived retrieval, level unknown |

   Tier becomes the primary sort key in `_merged_sort_key`, ahead of fit score. This is the
   change that makes "role → role" real rather than advisory.
3. Apply the same treatment in `filter_lateral`.

### Acceptance

- Horizontal move with an exact-level row and a same-track-3-levels-up row returns only the
  exact one.
- Exact-level rows sort above same-track rows regardless of their fuzzy title score.

---

## S4 — Replace `is_management_track` with a track attribute

### Problem

```python
@property
def is_management_track(self) -> bool:
    return self.track_id == "engineering_management"   # types.py:55-56
```

Three defects:

1. **Hardcoded to one literal.** False for every non-engineering ladder, including the
   marketing case that prompted this work. A marketing IC→management move is invisible to the
   only role-shape logic in the system.
2. **Partly dead.** In `classify_movement` both branches return the same value:

   ```python
   if start.track_id != target.track_id:
       if target.is_management_track and not start.is_management_track:
           return Movement.HORIZONTAL
       return Movement.HORIZONTAL          # identical
   ```

3. **Does not generalise.** A boolean per ladder shape invites `is_principal`,
   `is_staff`, `is_specialist` — and those are not the same kind of thing. "Management vs IC"
   is a property of the **ladder**; "principal / staff / senior" is **seniority on** a ladder,
   already modelled by `seniority_rank` (S1). The boolean conflates the two.

### Change

Model ladder shape as **data on the track**, not a predicate:

```sql
ALTER TABLE role_tracks
  ADD COLUMN IF NOT EXISTS ladder_kind TEXT NOT NULL DEFAULT 'ic';
--  'ic' | 'management' | 'specialist' | ... (open vocabulary, not an enum —
--  new ladder shapes must not require a migration)
```

- `TrackRecord` gains `ladder_kind: str = "ic"`.
- Curated seed: `engineering_management` → `management`; everything else `ic`.
- Synthesis emits `ladder_kind` (add to the prompt contract in `taxonomy/prompts.py` and
  `synthesis_schemas.py`) so new functions classify themselves.
- Delete the `is_management_track` property. Call sites become:

  | Call site | Replacement |
  |-----------|-------------|
  | `movement_to_transition_type` | `start.ladder_kind != target.ladder_kind and target.ladder_kind == "management"` → `ic_to_management` |
  | `aspiration_realism._is_reverse_transition` | management → ic |
  | `query_normalize` (`targets_management`) | same test; keep the existing regex as the unresolved-level fallback |
  | `classify_movement` | delete the dead branch |

**Why not delete the concept entirely:** `transition_type` is a real, load-bearing value —
it filters the retrieval SQL and drives an +8 ranking boost, and `ic_to_management` is one of
its four documented values. The concept stays; the hardcoded predicate goes.

**Seniority naming ("is_principal") is explicitly out of scope** — that belongs to
`seniority_rank`, and no new boolean should encode it.

### Acceptance

- A synthetic marketing management track classifies Marketing Analyst → Marketing Manager as
  `ic_to_management`.
- No literal track_id comparisons remain in `app/services/`.
- Adding a new ladder shape requires no schema change.

---

## S5 — Level-indexed retrieval leg

### Problem — the double resolve

After steps 1–2 both ends are canonical `level_id`s. Step 4 then performs **three fuzzy
operations** where one join would suffice:

| | Operation |
|---|---|
| a | profile title → `level_id` (alias / fuzzy / skills) |
| b | catalog `target_title` → `level_id` (`lookup_level`, fuzzy again) |
| c | profile title ↔ catalog title (`WRatio`) — *this is the ranking signal* |

(a) and (b) are reduced to a veto and a +5 boost; (c) decides the order. Resolution currently
feeds retrieval **recall** only, via `profile_role_like_patterns` →
`expand_aliases_for_levels` → ILIKE patterns. It never feeds **precision**.

The redundancy survives for one legitimate reason: curated rows have no level ids, so text is
the only key that works on every row. S2a removes that reason.

### Change

Add a fourth retrieval leg alongside lexical / dense / sparse, querying the existing composite
index directly:

```sql
SELECT ... FROM career_trajectories
 WHERE target_level_id = ANY($1)        -- resolved target + buffer window
   AND (start_level_id IS NULL OR start_level_id = ANY($2))
```

- Level ids for the window come from the resolved target's track and `seniority_rank` ± buffer.
- Feed the leg into `rrf_merge` with its own weight (`level_rrf_weight`, default **above**
  lexical — it is an identity match, not a string guess).
- When the leg returns rows, `text_only` candidates rank below every `exact_level` candidate
  (S3's tier ordering).
- When both roles resolve and the leg returns nothing, that is the honest "catalog has no
  path for this ask" signal → LLM generation (the `e6d789e` behaviour, now level-driven
  rather than text-driven).

### Acceptance

- A catalog row whose title shares no vocabulary with the profile's titles but whose
  `(start_level_id, target_level_id)` match is retrieved and ranked first.
- Query plan uses `idx_career_trajectories_start_target_level_id`.
- Fuzzy-fallback rate (S2a metric) trends down as backfill coverage rises.

---

## Sequencing

```
S1 ──┬──► S3 ──┐
     └──► S5 ◄─┤
S2a ──────────►┘
S2b  (independent)
S4   (independent)
```

Recommended order: **S1 → S2a → S3 → S5**, with S2b and S4 landed independently whenever
convenient. S1 first because every ordinal comparison in the system — including the ceiling
already shipped in `e6d789e` — is unsound until it lands.

## Out of scope

- `min(role_fit, skill_fit)` → weighted blend, and the two-legged skill match against
  `role_level_skills`. Specced separately; depends on S1 and S3 for a trustworthy role leg.
- Card presentation defects (`_path_card_title` rewriting the start role, `_why_path`
  emitting the source row's subtitle, duplicate cards surviving `_is_near_duplicate`).
- Semantic/embedding signal in **role resolution** (currently fuzzy-alias only).
