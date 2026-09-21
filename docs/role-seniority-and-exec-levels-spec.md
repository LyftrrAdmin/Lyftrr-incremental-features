# Role seniority on a global band, and the executive levels

Status: approved, implemented in two commits on `ai-hotfix`.
Scope: `apps/AI` taxonomy — `role_levels.seniority_rank`, `taxonomy/v1/taxonomy.json`,
the synthesis prompt/schema, and the two resolver sites that still read `ordinal` as seniority.

---

## 1. The defect

`role_levels.seniority_rank` was populated by migration `014` as `seniority_rank = ordinal`
for every curated level. `ordinal` is **per-track** and restarts at 1 in every track, so the
column that the whole matching stack now reads as *seniority* was in fact holding a
*track-local position*. Live, before this change:

| track | ordinal | seniority_rank | canonical title |
|---|---|---|---|
| `engineering_management` | 1 | 1 | Engineering Manager |
| `product_ic_eng` | 1 | 1 | Software Engineer I |
| `product_ic_eng` | 4 | 4 | Principal Engineer |
| `product_management` | 1 | 1 | Product Manager |

An Engineering Manager therefore read as *exactly as senior as a fresh graduate* and three
rungs *junior* to a Principal Engineer.

This was inert while horizontal moves were unbounded. Commit `7801aa3` gave `filter_horizontal`
a seniority bound, and the three-leg identity score (`12a9fee`) compares `seniority_rank`
across tracks in `_identity_with_tier`. Cross-track seniority comparison is now load-bearing,
and it was comparing track-local positions as though they were a global scale.

Adding C-suite levels on top of this would have made it worse: a CTO inserted at the next free
ordinal in `engineering_management` would have been `seniority_rank = 2` — junior to a Staff
Engineer, and one rung above a fresh EM.

### 1.1 The second mismatch: two scales on one column

`014` filled the same column from two different sources:

* **curated** levels ← `ordinal` (track-local position, 1..N per track);
* **synthetic** levels ← `role_level_synthesis.raw_response->>'ordinal_hint'`, which the v1
  synthesis prompt defines as *"seniority on a 1-5 scale, where 1 is entry (0-2 years),
  2 is early (3-5), 3 is mid (6-9), 4 is senior (10-14) and 5 is principal or above (15+)"*.

Two incomparable scales, one column, and every cross-track comparison reading it.

---

## 2. The global band

One scale for every level in every track, curated or synthetic:

| rank | meaning |
|---|---|
| 1 | entry / graduate |
| 2 | mid |
| 3 | senior |
| 4 | staff / lead |
| 5 | principal / senior manager |
| 6 | director |
| 7 | VP |
| 8 | C-level |

Two properties the band must have, and does:

* **Dense occupancy is not required.** A track may leave a rung empty. `product_ic_eng` has no
  "Software Engineer II" level, so band 2 is simply unoccupied on that ladder. The distance
  between two rungs is a real statement about seniority distance, not an artefact of how many
  rows a track happens to have.
* **Rank is never derived from row position.** `ordinal` keeps its existing meaning — a
  per-track uniqueness and allocation key, `UNIQUE (track_id, ordinal)`, assigned by
  `synthetic_level_writer._allocate_ordinal` in synthesis insertion order. It is unchanged by
  this work, and after this work nothing reads it as seniority (§5).

---

## 3. Placement of the 11 existing curated levels

| level_id | canonical title | old rank | **new rank** | reasoning |
|---|---|---|---|---|
| `product_ic_eng.sde_1` | Software Engineer I | 1 | **1** | Entry. Its aliases are "Junior Software Engineer", "New Grad", "Entry Level", "L3". |
| `product_ic_eng.sde_2` | Senior Software Engineer | 2 | **3** | The canonical title *is* "Senior". Band 2 (mid) is left empty on this ladder because the taxonomy has no distinct mid rung; "Software Engineer II" is an alias of this level, not a level. |
| `product_ic_eng.sde_3` | Staff Engineer | 3 | **4** | Staff is the band's own name for rung 4. |
| `product_ic_eng.sde_4` | Principal Engineer | 4 | **5** | Principal is the band's own name for rung 5. Aliases Distinguished / Senior Staff sit here too. |
| `engineering_management.em` | Engineering Manager | 1 | **4** | **The comparison that was wrong.** A first-line EM owns one team and is customarily promoted from a Senior or Staff engineer; the standard industry equivalence (Google L6, Meta E6, Amazon L6) puts EM level with **Staff Engineer**, one rung *below* Principal. Rank 4 encodes exactly that: EM == Staff, EM < Principal. It does *not* say an EM equals a graduate (rank 1, the old value) and it does not say an EM outranks a Principal Engineer. Band 5, "principal / **senior manager**", is where a Senior EM would go if the taxonomy had one; it does not, so the curated EM stays at 4. |
| `product_management.pm` | Product Manager | 1 | **3** | A PM's peer on the IC ladder is a senior engineer, not a graduate and not a Staff engineer. The level lumps APM → PM → Senior PM (all aliases), so it takes the midpoint of that span: senior. |
| `program_management.pmo` | Program Manager | 1 | **3** | Same argument. A TPM/Program Manager is peer to a senior IC. Placing PM and Program Manager both at 3 makes a PM ↔ Program Manager move read as a sideways move at equal seniority, which is what it is. |
| `analytics_ic.analyst` | Data Analyst | 1 | **1** | Entry analytics rung. |
| `analytics_ic.data_scientist` | Data Scientist | 2 | **2** | Mid. Unqualified "Data Scientist" is a mid IC role, genuinely the next rung above Data Analyst — adjacent on the band as well as on the ladder. |
| `it_services_ic.systems_engineer` | Systems Engineer | 1 | **1** | The IT-services fresher grade (Infosys/TCS/Wipro intake title). Entry. |
| `it_services_ic.product_engineer` | Software Engineer | 2 | **2** | The next services rung. Mid. |

None of these is computed from `ordinal`; each is written out explicitly in the migration and
in `taxonomy.json`.

### 3.1 Is EM == Staff Engineer right?

It is the placement I believe, and it is the one implemented. The alternatives were:

* **EM at 3 (senior)** — a first-line EM below a Staff Engineer. Defensible at companies with
  large management ladders, but it reinstates a weaker form of the bug we are fixing: it makes
  Senior SWE → EM read as a *lateral* move and Staff → EM read as a demotion.
* **EM at 5 (principal)** — an EM above a Principal Engineer. This is the mirror of the old bug
  in the other direction, and it would make the IC ladder terminate below the first rung of
  management, which is exactly the "management is more senior than engineering" claim the dual
  ladder exists to deny.

Rank 4 says: *the first management rung and the Staff IC rung are the same altitude, reached
by different routes.* Staff → EM is `LATERAL`; Senior SWE → EM is a step up; Principal → EM is
a step down in rank while staying the same person's plausible next move. All three read
correctly.

---

## 4. Reconciling the synthetic 1-5 scale

The v1 prompt's `ordinal_hint` is **not** a compressed version of the 1-8 band. Read its own
definition: 1 entry, 2 early (3-5 yrs), 3 mid (6-9), 4 senior (10-14), 5 principal-or-above.
Those are the band's **bottom five rungs, in order, one-for-one** — with one defect: the top
bucket is open-ended ("principal **or above**"), so it collapses principal, director, VP and
C-level into the single value 5.

So the correct reconciliation is **not** a linear stretch (`{1,2,3,4,5} → {1,3,5,6,8}`), which
would promote a synthesized *Marketing Analyst* (hint 2) to rank 3 "senior" — a statement the
model never made. It is:

* **identity mapping for stored v1 rows**: hint *n* → rank *n*, for n in 1..5. Correct by
  construction for 1..4; at 5 it is the most the v1 prompt can support, and it errs
  *downward* (a v1-synthesized CMO reads as "principal", not "C-level"), which is the safe
  direction: the failure mode this whole spec exists to remove is over-ranking.
* **the prompt is re-based** so no new row is ever produced on the truncated scale.

### 4.1 Prompt v2 — synthesis emits the band directly

`PROMPT_VERSION` goes `v1` → `v2`. The response field is renamed `ordinal_hint` →
`seniority_rank` and re-specified as the 1-8 band verbatim, with the band table inlined in the
prompt so the model is choosing a labelled rung rather than interpolating a number:

```
- seniority_rank: seniority on this 1-8 scale, the SAME scale used for every other role in
  the taxonomy: 1 entry/graduate, 2 mid, 3 senior, 4 staff or lead, 5 principal or senior
  manager, 6 director, 7 VP, 8 C-level (CEO, CTO, CFO, CMO, COO, CPO).
  Judge from the title first and the stated experience band second. Years of experience alone
  never justify 6, 7 or 8 -- those are scope, not tenure.
```

`SynthesizedLevel.seniority_rank` validates `1 <= value <= 8`. `ordinal_hint` is accepted as a
**deprecated input alias** (`validation_alias=AliasChoices("seniority_rank", "ordinal_hint")`)
so a v1 row replayed out of `raw_response` still parses; it is never emitted.

`synthetic_level_writer.write_synthesized_level` writes `synthesized.seniority_rank` into
`role_levels.seniority_rank` — the same column, the same scale, no conversion anywhere. That
is what stops the two scales drifting apart again: there is now exactly one scale and exactly
one field name carrying it, end to end.

Existing v1 rows are **not** re-synthesized (the `PROMPT_VERSION` docstring is explicit that a
version bump does not trigger re-synthesis). They keep their 1..5 values, which remain valid
band values. A v1 exec title will be under-ranked until it is re-synthesized or curated; this
is recorded here rather than papered over.

---

## 5. Removing the last two `ordinal`-as-seniority reads

Two sites in `role_resolution.py` still read `ordinal` as seniority, and adding exec levels
turns both into live hazards (a 15-year-experience hint would clamp to the *highest ordinal*
in `engineering_management`, which after commit B is the CTO).

1. `_yoe_bonus` scored `abs(level.ordinal - yoe_hint)`. It now scores
   `abs(level.seniority_rank - yoe_hint)` and returns 0 when the rank is unknown.
2. `_level_in_track_by_ordinal` → **`_level_in_track_by_seniority`**. It selected the level
   whose `ordinal` equalled the wanted value, falling back to the *last* level in the track.
   It now selects the level whose `seniority_rank` is **nearest** the wanted value, breaking
   ties toward the **lower** rank, and ignores levels with an unknown rank. Tie-to-lower is
   deliberate: this path is fed by a bare seniority word ("Senior …") or by years of
   experience, and over-promotion is the failure mode being removed. The old
   fall-back-to-the-top behaviour is what would have handed "Engineering Manager, 16 years"
   the CTO seat.

`SENIORITY_ORDINALS` (the "Senior"/"Staff"/"Principal" word → number table in
`title_normalizer.py`) is re-based onto the band for the same reason — it feeds the wanted
value above. `junior|i|1|entry|new grad|l3|associate → 1`, `ii|2 → 2`, `senior|sr → 3`,
`iii|3|staff|lead → 4`, `iv|4|principal|distinguished → 5`, `v|5 → 5`, plus
`director → 6`, `vp|vice president → 7`, `chief → 8` for commit B. Years of experience still
cap at 5: tenure never evidences a director, VP or C-level seat.

---

## 6. Migration strategy: amend `014`, add `016`

`014` has never run in production. Its curated arm, `UPDATE role_levels SET seniority_rank =
ordinal WHERE is_synthetic = false`, is **deleted in place** rather than overridden by the new
migration.

Overriding would have been enough for the local and staging databases, but it would leave a
loaded gun in the tree: a fresh database bootstrapped through `014` and stopped before `016`
— a partial checkpoint restore, a hand-run migration, a test fixture that applies "the
seniority migration" — would silently receive track-local values, which is a wrong answer that
looks like a right one. Deleting the arm makes that value *unreachable* instead of merely
*overwritten*. `014` keeps its column-add and its synthetic `ordinal_hint` recovery, which are
both still correct.

`016_role_level_seniority_global_band.sql` then:

* writes the 11 explicit curated ranks from §3 from a `VALUES` list keyed on `level_id`,
  unconditionally (no `IS NULL` guard) so it is **idempotent and re-runnable** and so it
  *corrects* a database that already carries the track-local values;
* asserts nothing about synthetic rows — §4's identity mapping means they need no UPDATE at
  all, which is the strongest form of "the two scales are now one";
* is a no-op on a level_id that does not exist, so it runs before or after `017`.

`taxonomy.json` carries the same 11 values explicitly, so the JSON fallback and the Postgres
path agree row for row.

### 6.1 The loader's curated default

`loader._parse_taxonomy_payload` defaulted an absent `seniority_rank` on a *curated* level to
`ordinal` — the same track-local bug, in the JSON path. It now defaults to `None` (unknown),
matching what `LevelRecord.seniority_rank` already documents: *"None means unknown seniority:
callers must skip seniority comparisons rather than fall back to `ordinal`."* Every curated
level in the shipped `taxonomy.json` carries an explicit rank, so nothing real degrades; a
hand-written fixture that omits the field now honestly reads as unknown, and
`classify_movement` already handles unknown by returning `VERTICAL` rather than switching every
filter off.

---

## 7. The executive levels (commit B)

### 7.1 Extend the management tracks; do not create a C-suite track

Seniority comparison and movement classification both require candidates to **share a
`track_id`**: `classify_movement` returns `HORIZONTAL` for *any* `start.track_id !=
target.track_id` before it looks at seniority at all, and `filter_vertical` drops every
candidate whose target track differs from the start track.

A standalone `c_suite` track would therefore make **every** promotion into it classify as
`HORIZONTAL` — routing it into `filter_horizontal`, the path that had no seniority bound at
all until `7801aa3` this morning, and which still applies only a bound relative to the ask. A
Junior SWE asking for CTO would get CTO-track rows with no ladder relationship to their start
at all. Extending the existing ladders upward keeps CTO on the same ladder as EM, so
EM → CTO is `VERTICAL` with a real 4-rung gap and the vertical filters apply.

| track | ladder after commit B |
|---|---|
| `engineering_management` | Engineering Manager (4) → Director of Engineering (6) → VP Engineering (7) → CTO (8) |
| `product_management` | Product Manager (3) → Director of Product (6) → VP Product (7) → CPO (8) |

Band 5 is left empty on both: neither ladder has a "Senior Engineering Manager" / "Group PM"
level, and inventing one to make the band dense would be inventing a level that no alias
resolves to. The 4→6 gap is a true statement — Director is two rungs above a first-line EM.

`engineering_management` already carries `ladder_kind='management'`. **`product_management`
carries `ladder_kind='ic'`** and is changed to `'management'` in commit B, because it now holds
Director/VP/CPO. This makes `movement_to_transition_type` return `ic_to_management` for
SWE → PM-track moves and makes `aspiration_realism._is_step_down` treat a PM-track → IC move
as a step down, both of which are correct once the track holds exec management levels.
`program_management` is left `'ic'` — no management level is added to it.

### 7.2 CEO and COO

**Decision: no cross-functional exec track is created. CEO and COO are not added.**

Reasoning. Every other level in this taxonomy exists so that a *readiness* leg can be computed
against `role_level_skills` and a *movement* can be classified against a ladder. A CEO level
gives neither:

* It belongs to no function ladder by construction, so wherever it is placed, reaching it
  classifies `HORIZONTAL` and is scored by `filter_horizontal`'s ask-relative bound. Arguably
  true of a real CEO move — one does not get promoted to CEO along a rung — but it means the
  level contributes no ordering information, which is the only thing a level is for here.
* A `role_level_skills` expectation set for "CEO" would be invented rather than observed. The
  spec's own rule is that a synthesized level's skills drive the questionnaire and the BARS
  anchors for every future user who types that title; a guessed CEO skill set is worse than no
  skill set.
* Both titles already resolve *somewhere* useful in practice: "CEO" is a founder/GM title far
  more often than it is a rung, and the honest answer for a Riser who types it is the
  aspiration-realism path (`requiresRealityCheck`), not a card claiming a route.

If a cross-functional exec track is wanted later, it should arrive with real expectation data
and with an explicit decision about how `filter_horizontal` should bound it — not as a side
effect of adding CTO.

### 7.3 New level inventory

Each new level carries `level_id`, the next free `ordinal` in its track, a band
`seniority_rank`, a `canonical_title`, aliases, and `role_level_skills` expectations (without
expectations the readiness leg returns `None` for anything targeting them).

| level_id | ordinal | rank | canonical title | aliases |
|---|---|---|---|---|
| `engineering_management.director` | 2 | 6 | Director of Engineering | Director of Engineering, Engineering Director, Director, Engineering, Head of Engineering, Senior Engineering Manager, Director of Software Engineering |
| `engineering_management.vp_eng` | 3 | 7 | VP Engineering | VP Engineering, VP of Engineering, Vice President of Engineering, Vice President Engineering, SVP Engineering, Senior Director of Engineering |
| `engineering_management.cto` | 4 | 8 | Chief Technology Officer | CTO, Chief Technology Officer, Chief Technical Officer, Chief Architect (exec), VP of Technology, Head of Technology |
| `product_management.director` | 2 | 6 | Director of Product | Director of Product, Director of Product Management, Product Director, Head of Product, Group Product Manager |
| `product_management.vp_product` | 3 | 7 | VP Product | VP Product, VP of Product, Vice President of Product, SVP Product, Senior Director of Product |
| `product_management.cpo` | 4 | 8 | Chief Product Officer | CPO, Chief Product Officer, Chief Product and Technology Officer |

Expectations (`role_level_skills`) are drawn from the skill keys already in `skills.json`, in
the same shape the curated levels use (3-5 rows, `core` / `nice_to_have`, `min_proficiency`
0-3), rising with the rung.

Landed in **both** `taxonomy/v1/taxonomy.json` and
`infra/sql/017_exec_role_levels.sql`, since `loader.load_taxonomy` reads Postgres first and
falls back to the JSON.

---

## 8. Blast radius and how it was measured

This change moves every cross-track seniority comparison, so it is measured rather than
argued. Against the live local database, before and after:

* role resolution (`level_id`, `method`, `confidence`) for the marketing fixture titles and
  the curated engineering titles;
* `classify_movement` for 15 pairs, including SDE-1 → EM, Principal → EM, SDE-1 → PM and
  Marketing Analyst → Marketing Manager;
* the marketing harness (`probe_marketing_match.py`), calling **both** `load_taxonomy` and
  `load_role_level_skills` — omitting the second silently changes the numbers;
* the S3 diagnostic, `Junior Software Engineer → Chief Technology Officer, 2 years`.

Results are recorded in `.superpowers/sdd/seniority-rebase-report.md`.
