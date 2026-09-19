# Trajectory match score — three-leg derivation

**Status:** Spec
**Date:** 2026-09-19
**Branch:** `ai-hotfix`
**Related:** [Matching design](./trajectory-matching-design.md) — this is S6 ("fit rerank") plus the
re-basing of `role_fit` deferred from RC8.

---

## 1. Problem

`matchScorePct` is displayed as a match percentage — `"{n}% Profile Fit"`
(`generating/page.tsx:108`), a colour-banded `"{n}%"` (`options/page.tsx:318`), `"{n}% match"`
(`refine/page.tsx:533`). It is derived as a ranking key, and does not behave like a percentage.

### 1.1 The dominant term cannot discriminate

`role_fit`'s base is `rapidfuzz.WRatio` over job titles. Measured:

```
marketing manager  vs  head of marketing         65.8
marketing manager  vs  chief marketing officer   65.8   <-- identical
marketing manager  vs  software engineer         47.1
```

The metric scores a one-rung overshoot and a four-rung overshoot **exactly the same**. It supplies
most of the score's magnitude (~83 of a ~96 pre-penalty base) and none of its discrimination. All
separation between candidates today comes from the overshoot penalty and the skill leg.

It also cannot go low: an unrelated role floors at ~47, a same-domain wrong role at ~66.

### 1.2 `item.title` is in both field lists

`score_trajectory_for_profile` builds `start_fields` and `target_fields` that both contain
`item.title`. A row titled `"A to B"` therefore scores ~100 on the *current-role* leg whenever A is
the Riser's role, regardless of how wrong B is. Half the base is free.

### 1.3 The vector is computed and discarded

`_dense_id_scores_from_vec` runs on every request (`bff_trajectory_catalog.py:1318`). Its output
feeds RRF candidate ordering (`:1337`), is stored in `retrieval_by_id` (`:1345`), and is used as the
**tiebreak** in `_merged_sort_key` (`:1399`). `score_trajectory_dual_fit` never sees it.

`embedding_text` carries precisely the information that separates same-transition candidates —
seniority band, company type, region, route flavour, and explicit preference statements such as
*"suitable for … who prefer solving deep technical problems over people management"*. None of it
reaches the score.

### 1.4 Observed, live (seeded DB, production code path)

```
88.0%  Marketing Analyst to Marketing Manager   exact ask
70.6%  Marketing Analyst to Head of Marketing   one rung above the ask
       Marketing Analyst to Chief Marketing Officer  — filtered, never carded
```

A path that is not what was asked for presents as a 70% match.

---

## 2. Design

Three legs, each answering a different question, each able to reach a low value.

| Leg | Question | Source | Status |
|-----|----------|--------|--------|
| **Identity** | Is this the transition I asked for? | taxonomy level relationship | replaces the string base when levels resolve |
| **Readiness** | How close am I to being able to do it? | `role_level_skills` coverage | exists (`score_expectation_coverage`) |
| **Fit** | Of the valid paths, which suits me? | vector similarity on `embedding_text` | computed today, never wired in |

`combined = (wi·identity + wr·readiness + wf·fit) / Σ(weights of present legs)`

Defaults `wi=0.5`, `wr=0.3`, `wf=0.2`, all configurable. A leg that is `None` drops out and the
remaining weights renormalise — an absent leg is absence of evidence, never evidence of a poor fit.
This is the rule `blend_dual_fit` already applies to `skill_fit`.

### 2.1 Identity leg

Computed from the taxonomy, not from strings. It must be able to reach a genuinely low value —
that is the whole point.

**Target relationship** (primary):

| Case | Score |
|------|-------|
| `target_level_id` == resolved target | 100 |
| same track, N seniority ranks above | `100 − N · identity_overshoot_step` (default step 35) |
| same track, below the ask | `100 − M · identity_undershoot_step` (default step 25) |
| different track, but the row's target track == resolved target's track | 100 |
| different track entirely | `identity_wrong_track_score` (default 20) |

**Start relationship** (modifier, capped):

| Case | Adjustment |
|------|-----------|
| start level == resolved start | 0 |
| start below the Riser (path is walkable, they have already covered it) | 0 |
| start above the Riser | `− identity_start_above_penalty` (default 20) |
| start in a different track from the Riser's start | `− identity_start_offtrack_penalty` (default 15) |

`identity = clamp(target_component + start_adjustment, 0, 100)`.

**Fallback.** When either level is unresolved, fall back to today's `WRatio` base **with
`item.title` removed from both field lists** (§1.2). Record which path produced the value.

### 2.2 Readiness leg

Unchanged from the current implementation: `score_expectation_coverage` against the row's target
level, with the capped document-bag fallback (`DOCUMENT_SKILL_FIT_CAP`) when the level is unknown,
and `None` when the profile has no resolved skill keys.

### 2.3 Fit leg

Cosine similarity between a **title-free** profile fit query and the row's stored `embedding`.

The fit query is built from ambition, stated preferences, industry, timeline and skill *character*
— and deliberately **excludes role titles**, because titles are consumed by the identity leg and
including them flattens similarity across every candidate for the same transition (design D7).

**One round trip.** The retrieval query and the fit query are embedded in a single batched
`provider.embed([retrieval_q, fit_q])` call, so this adds a vector but not a request.

`fit = None` when embeddings are unavailable (mock provider, no embedding configured, the row has no
stored `embedding`, or the embed call fails). It then drops out of the blend per §2.

---

## 3. What this fixes

- The identity leg **can** reach 20. A wrong-track row scores like a wrong-track row.
- A one-rung overshoot lands near 65 on identity rather than 93, so it no longer presents as a
  near-match.
- The vector finally discriminates between same-transition candidates, which is the only thing that
  can separate a performance-marketing route from a brand route for a given person.
- `combined` becomes interpretable per leg, and each leg is independently loggable.

---

## 4. Acceptance criteria

Measured on the seeded local harness (`postgresql://postgres:password@localhost:55432/lyftrr`) via
the real `retrieve_merged_paths_with_context` path, for:

```python
ProfileFields(current_role="Marketing Analyst", target_role="Marketing Manager",
              years_experience=3, skills=("data_analysis","excel","communication"),
              industry="Marketing", target_timeline="2 years")
```

| # | Criterion |
|---|-----------|
| A1 | `traj_mk_analyst_to_manager` (exact) scores **≥ 85** |
| A2a | `traj_mk_analyst_to_head` (one rung above) scores **≤ 70** |
| A2b | …and **≥ `identity_min_carded`** (65). A carded candidate is a legitimate option and must not read as terrible. |
| A3 | Spread between them **≥ 25 points** |
| A4 | Manager ranks first |
| A5 | Every leg is present in the observability payload, with its source |
| A6 | Suite failure count stays at the 9 pre-existing; pass count rises |

A2a/A2b together are the criteria that matter. Today the pair is 88.0 / 70.6 — a 17-point spread.
The target is 100 / 65, a 35-point spread.

**No filtering threshold changes.** `trajectory_max_target_overshoot_levels` stays at 1, so a one-rung
overshoot continues to be shortlisted and carded exactly as it is today. The requirement is
*display* discrimination, not different shortlisting.

### 4.3 Filter/identity consistency invariant

> Any candidate that survives filtering scores at or above `identity_min_carded`. Any candidate
> scoring below it should have been rejected by the filter.

With the defaults that floor is 65: the filter admits at most a one-rung overshoot, and one rung
costs `identity_overshoot_step` (35). The lower bands — two-rung 30, wrong-track 20 — are therefore
unreachable through the normal path, and exist for the unresolved-level fallback and diagnostics.

This must be enforced by test, not by comment: for every overshoot level the filter admits,
identity ≥ the floor; for the first level it rejects, identity < the floor. That test is what stops
the buffer and the decay step drifting apart — raise the buffer to 2 without touching the step and
it goes red.

**Prerequisite — `filter_horizontal` is unbounded.** `filter_vertical` enforces the buffer and
`filter_lateral` bounds by equal seniority, but `filter_horizontal` keeps any row whose target track
matches, at any seniority. An IC→management move classifies HORIZONTAL, so a row several rungs above
the ask survives and is carded — the original bug, still live. The invariant above cannot hold until
that bound exists. Fix it first, as its own commit.

### 4.1 A constraint on validating the fit leg

The seeded fixture rows carry **no `embedding`**, and `_embed_query_vector` returns `None` under the
mock provider. So the fit leg cannot be exercised end-to-end on the harness as it stands — it will
correctly evaluate to `None` and drop out.

Therefore:
- **Legs 1 and 2 are validated live** against the harness, and A1–A4 must be met with the fit leg
  absent. The identity leg alone has to carry the spread.
- **Leg 3 is validated in tests** with a deterministic injected embedding provider, plus a unit test
  proving both queries are embedded in **one** batched call and that the fit query contains no role
  titles.
- Live end-to-end validation of leg 3 needs real embeddings backfilled onto the fixture rows. Out of
  scope here; recorded as a follow-up.

---

## 4.2 The LLM-generated card

`compose_requested_and_catalog_cards` currently forces the generated card to 100, twice
(`score=100.0` into `_catalog_item_to_path_dict`, then `card["matchScorePct"] = 100`).

Under the three-leg model **only the identity leg is legitimately 100.** A generated path is the
stated transition by construction, so it earns identity = 100 — but readiness is whatever the
profile's coverage of the target level's expectations actually is, and forcing the whole number to
100 asserts a readiness that was never measured.

This matters more after this branch than before it, because three separate changes route more
traffic to generation: the movement filters returning `[]` instead of the pool, the unresolved-start
gate, and identity-first matching. If every generated card reads 100%, 100% becomes the modal value
and the number carries no information in the common case. It also makes a generated card
unbeatable by a curated path that genuinely suits the Riser better.

**Required:** score the generated card through the same three legs, with identity pinned to 100
(earned, not asserted) and readiness/fit computed normally. It should still rank first for the
stated ask — identity at 100 versus ~65 for a one-rung overshoot is decisive — without claiming
readiness it has not measured.

**Also:** `stub_paths_from_profile` hardcodes `matchScorePct` of 88 and 82. Those are fabricated and
shown whenever generation fails. Either derive them or drop the percentage from stub cards.

---

## 5. Out of scope

- Re-tuning `matchColor` bands in the frontend, and recalibrating
  `trajectory_bff_min_profile_fit` (60.0) against the new distribution. Both must follow this
  change; neither should be guessed at before the distribution is known.
- `trajectory_overshoot_penalty_per_level` (12.0) becomes redundant once identity subsumes it —
  the penalty and the identity leg would otherwise both charge for the same overshoot. Decide during
  implementation whether to retire it or keep it as the unresolved-level fallback's penalty only.
- The unstated-proficiency default of 2, which inflates the readiness leg's apparent discrimination
  (see the RC8 review). Tracked separately.

---

## 6. Unassessed proficiency — infer from the resolved current level

*Added 2026-09-19 after the flat-default work (`e496159`).*

### 6.1 The distinction that was being missed

The comparison in `score_expectation_coverage` is:

```python
actual   = prof_map.get(exp.skill_key, UNSTATED_PROFICIENCY_DEFAULT)   # PERSON — invented
required = max(0, min(3, exp.min_proficiency))                          # ROLE — real data
```

**The role's requirement is never defaulted** — `min_proficiency` is real. The only invention is on the
person's side, for a skill they claim but have no assessed proficiency for. The code has no way to say
"actual is unknown", so it fabricates a number to keep the comparison evaluable. Same failure shape as
the domain check collapsing UNKNOWN into "pass", and as `min(role_fit, skill_fit)` collapsing two
signals into one.

### 6.2 Rule

By the time readiness is scored, `resolve_roles_for_profile` has already run, so the Riser's **current
level** is known — and that level's `role_level_skills` state what proficiency a holder of that role is
expected to have. Use it.

For each expectation of the candidate's target level whose `skill_key` the profile claims:

| Case | Proficiency used |
|------|------------------|
| assessed value present | the assessed value |
| unassessed, and the skill IS in the resolved **current** level's expectations | that expectation's `min_proficiency` |
| unassessed, and the skill is NOT in the current level's expectations | **1** (floor) |
| current level unresolved | **1** (floor) for every unassessed skill |

Skills the profile does not claim are unchanged: no credit.

**The floor is deliberate — do not exclude unclaimed-by-the-role skills from the denominator.** A skill
the Riser holds that their current role does not require is often the most load-bearing signal in a
pivot: a data analyst moving into finance who has already done cashflow analysis carries exactly that
signal, and dropping it from the score because Data Analyst does not list it would erase the evidence
that makes the pivot plausible. BARS will recalibrate these values later; until then a floor keeps the
signal rather than discarding it.

### 6.3 Role resolution keeps the flat floor — this is not optional

`role_resolution._score_level_skills` shares this scorer, and resolution is what **produces** the
current level. Inferring the profile's proficiency *from* the resolved level while resolving would be
circular. Resolution therefore keeps the flat `UNSTATED_PROFICIENCY_DEFAULT` of 1, and the two paths
differ on purpose. Both call sites must carry a comment saying so, or someone will "unify" them and
reintroduce the cycle.

### 6.4 Expected effect

Measured against the seeded fixture (`core` weight 2, `nice_to_have` 1), current role
`marketing_analyst` expects `data_analysis(core,2)`, `excel(core,2)`, `communication(nice,1)`:

| vs `marketing_manager` | flat 1 (today) | inferred |
|---|---|---|
| communication | 1 vs 2 → half | 1 vs 2 → half |
| stakeholder_mgmt | not claimed → 0 | not claimed → 0 |
| data_analysis | 1 vs 2 → half | **2 vs 2 → full** |
| **readiness** | **30.0** | **40.0** |

Head of Marketing wants everything at 3 and the inferred values are 1–2, so it stays at 16.7. The exact
match rises, the overshoot does not, and the spread widens from 26.9 toward ~30.6.

### 6.5 Acceptance

Same harness and profile as §4. Ordering and tiers must hold; `traj_mk_analyst_to_manager` first.
Readiness for the exact match must rise above its flat-default value. **The resolution diff must show
no `level_id` or `method` changes** — §6.3 exists to guarantee that, so any change there means the
circularity leaked.
