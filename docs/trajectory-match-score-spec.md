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

Three legs, each answering a different question, each able to reach a low value. **Two of them are
blended into the displayed score; the third orders candidates within a tier.**

| Leg | Question | Source | Role |
|-----|----------|--------|------|
| **Identity** | Is this the transition I asked for? | taxonomy level relationship | blended (weight `wi`) |
| **Readiness** | How close am I to being able to do it? | `role_level_skills` coverage | blended (weight `wr`) |
| **Fit** | Of the paths that ARE the transition I asked for, which suits me? | vector similarity on `embedding_text` | **within-tier ordering signal, not blended** |

```
matchScorePct = combined = (wi·identity + wr·readiness) / Σ(weights of present legs)
sort key      = (matchTier rank, −combined, −fit, title)
```

Defaults `wi=0.5`, `wr=0.3`, both configurable. **There is deliberately no `wf` / `TRAJECTORY_FIT_WEIGHT`.**
A leg that is `None` drops out and the remaining weights renormalise — an absent leg is absence of
evidence, never evidence of a poor fit. This is the rule `blend_dual_fit` already applies to
`skill_fit`.

The two rules together encode design decision **D1, identity-first**: the stated ask outranks
preference, always. Tier is the primary sort term, so fit can never lift a one-rung overshoot above
an exact match no matter how strongly the Riser's ambition text leans that way.

### 2.0 Why fit is not blended (the global blend was tried, and was wrong)

The first implementation (`12a9fee`) blended all three legs globally at `0.5 / 0.3 / 0.2`. That
contradicts this document's own framing — *taxonomy = identity, vector = fit-**within**-identity* —
and the contradiction is measurable, not theoretical. Evidence is recorded in §2.4. The short form:

Fit measures suitability **within** an identity. Averaging it across candidates that hold
**different** identities mixes two incomparable questions and, arithmetically, drags them together:
fit is near-flat across a candidate set (it is answering "does this person's ambition sound like
this text?", which is similar for every plausible route), while identity spans 80 points. A
near-flat term in a weighted mean is a *compressor* — it pulls every candidate toward the set mean
and away from the separation identity had already established.

The fix is not to delete the leg. The inversion test in §2.4 shows it reads genuine preference and
is the only leg that responds to `career_ambition` at all. The fix is to apply it where its
question is the right one: **within a tier**, where identity and readiness are constant by
construction and it is the only thing left that can discriminate.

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

### 2.3 Fit leg — a within-tier ordering signal

Cosine similarity between a **title-free** profile fit query and the row's stored `embedding`.

**It is not a term in `matchScorePct`.** It is the third term of the sort key, behind tier and the
blend, and it is reported on the card as `fitPct` for transparency — so a card's position among its
equal-scoring siblings is explainable rather than arbitrary.

**Why within-tier is exactly where it belongs.** `matchTier == "exact"` means the candidate's
`target_level_id` **is** the resolved target. Every row in that tier therefore shares the target
level; identity is computed from that level relationship and readiness from that level's
expectations, so every row in the tier has **identical identity and identical readiness**.
`combined` ties by construction, and fit is the only term that can order them. The same argument
holds for each of the other tiers: rows in `two_or_more_levels_above` that share a target level tie
on the blend too (measured: `cmo_a` / `cmo_b`, §2.4). This is the exact case the leg was introduced
for in §1.3 — "the only thing that can separate a performance-marketing route from a brand route" —
and it is now the only case in which the leg acts.

A missing fit (mock provider, no stored vector) sorts as `−1`, so a row with no fit evidence never
displaces one that has it. It never affects `combined`, so its absence changes no displayed number.

### 2.4 Evidence: the A/B that removed the weight, and the inversion test that kept the leg

Both measured on the live local harness with real Vertex providers, real embeddings, and the real
`retrieve_merged_paths_with_context` path. Probes: `probe_marketing_match.py`,
`probe_fit_inversion.py`, `probe_fit_within_tier.py`.

**A/B — the global blend compresses.** Same request (Marketing Analyst → Marketing Manager, 2 years),
only the fit weight changed:

| `TRAJECTORY_FIT_WEIGHT` | manager | head | gap |
|---|---|---|---|
| 0.2 (the global blend) | 75.3 | 49.8 | **25.5** |
| 0 (fit not blended) | 77.5 | 46.9 | **30.6** |

Dropping the leg from the blend **widens** the displayed separation by 5.1 points. The cause is
arithmetic, not a fixture artefact: fit scores the two candidates similarly (76.55 vs 71.91) while
identity separates them by 35, so the near-flat leg pulls both toward the middle.

**Inversion — the leg itself is sound.** Everything held constant, only `career_ambition` flipped
from analytics-oriented to brand-oriented:

| Row | analytics ambition | brand ambition | Δ |
|---|---|---|---|
| manager (analytics text) | 76.55 | 70.50 | −6.04 |
| head (brand text) | 71.91 | 75.03 | +3.12 |
| cmo_a (exec text) | 70.26 | 75.76 | +5.50 |
| cmo_b (long exec text) | 64.91 | 73.77 | +8.86 |

head-minus-manager swing **+9.17**; the ordering fully inverts. Monotone in the right direction, and
fit is the **only** leg that responds to `career_ambition` at all — identity and readiness are
structurally blind to it. So the leg is kept, and applied within a tier.

**After the change, live.** Manager 77.50 (identity 100, readiness 40), head 46.88 (identity 65,
readiness 16.67), gap **30.62**, manager first. Within-tier: `cmo_a` / `cmo_b` share
`synthetic_marketing.chief_marketing_officer`, tie at 18.75 on identity, readiness and the blend,
and fit alone orders them (70.26 > 64.91). Cross-tier: under the brand ambition fit prefers head
(75.03 > 70.50) and manager **still** ranks first — preference does not overturn the stated ask.

The fit query is built from ambition, stated preferences, industry, timeline and skill *character*
— and deliberately **excludes role titles**, because titles are consumed by the identity leg and
including them flattens similarity across every candidate for the same transition (design D7).

**One round trip.** The retrieval query and the fit query are embedded in a single batched
`provider.embed([retrieval_q, fit_q])` call, so this adds a vector but not a request.

`fit = None` when embeddings are unavailable (mock provider, no embedding configured, the row has no
stored `embedding`, or the embed call fails). It then sorts last within its tier per §2.3, and
changes no displayed number.

---

## 3. What this fixes

- The identity leg **can** reach 20. A wrong-track row scores like a wrong-track row.
- A one-rung overshoot lands near 65 on identity rather than 93, so it no longer presents as a
  near-match.
- The vector finally discriminates between same-transition candidates, which is the only thing that
  can separate a performance-marketing route from a brand route for a given person — and it does so
  **where that comparison is meaningful** (within a tier), rather than by averaging across
  candidates whose identities differ.
- `combined` becomes interpretable per leg, and each leg is independently loggable.
- Ordering is one rule in one place (`dual_fit_sort_key`), applied at both sort sites.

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
| A7 | **Within-tier ordering.** Two rows sharing a target level tie on identity, readiness and `combined`, and fit alone orders them, in the direction of their fit values |
| A8 | **Cross-tier ordering is fit-immune.** Under an ambition whose fit prefers the one-rung overshoot, the exact-tier match still ranks first |

A2a/A2b together are the criteria that matter. Today the pair is 88.0 / 70.6 — a 17-point spread.
The target is 100 / 65, a 35-point spread.

A7 and A8 are what prove the corrected design, and they are the criteria that would have caught the
global blend: A8 is unenforceable while fit is a weighted term, because a large enough fit advantage
can always overturn an identity deficit. Last measured: A1–A4 met at 77.50 / 46.88, gap 30.62;
A7 met on `cmo_a` / `cmo_b` (tie at 18.75, fit 70.26 > 64.91, order matches); A8 met under the brand
ambition (fit prefers head 75.03 > 70.50, manager still first). See §2.4.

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

**Follow-up now closed.** Embeddings have since been backfilled onto the marketing fixture rows, so
the fit leg *is* exercised live — that is what produced the A/B and inversion evidence in §2.4, and
what makes A7/A8 measurable rather than mock-only. Note that A1–A4 remain **unaffected** by the fit
leg's presence by construction now: fit is not in `combined`, so the live numbers are the same
whether or not embeddings are available. That is a property of the corrected design, not a
coincidence — and it is why the §4.1 constraint no longer binds.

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
(earned, not asserted) and readiness/fit computed normally — readiness into the blend, fit onto the
card and the sort key. It should still rank first for the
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

## 7. The 0% recommendation — identity constants on the 8-band, and the nearer goal as the effective target

One screen, contradicting itself. `Junior Software Engineer → Chief Technology Officer, 2 years`:

```
Reality check:  requiresRealityCheck=true, score 28, "10-15 years",
                realisticNearestStep = "Engineering Manager"

 81%  Junior Software Engineer to Chief Technology Officer   [BEST MATCH]  10-15 years  tier='exact'
  0%  Junior Software Engineer to Engineering Manager                      2-4 years    tier='below_ask'
```

The role the reality check has just recommended is displayed at 0%, beside an 81% best match for the goal
the same payload calls unrealistic. Two independent defects meet here and both are fixed below.

### 7.1 The identity constants were calibrated to a range that no longer exists

`1cb7930` / `a4b80f4` re-based `seniority_rank` from a track-local 1–4 onto one global 1–8 band
(1 entry · 2 mid · 3 senior · 4 staff/lead · 5 principal/sr-mgr · 6 director · 7 VP · 8 C-level). The
constants that *consume* that scale were not retuned. Both identity decays are linear in rungs, so
doubling the reachable distance doubled what they can charge:

| | before | after | why |
|---|---|---|---|
| `trajectory_identity_undershoot_step` | 25 | **10** | 4 rungs (EM 4 vs CTO 8) cost 100 → identity **0** |
| `trajectory_identity_overshoot_step` | 35 | **35** (unchanged) | coupled to `max_target_overshoot_levels`, not to the band width |
| `trajectory_identity_wrong_track_score` | 20 | **20** (unchanged) | now also the floor for same-track verdicts |
| `trajectory_identity_min_carded` | 65 | **65** (unchanged) | = 100 − 1 × 35, see §4.3 |

**Overshoot and `min_carded` are deliberately untouched.** They are calibrated against
`trajectory_max_target_overshoot_levels` (still 1), not against how many rungs the scale has: however
wide the band, only *one* rung of overshoot ever reaches a card, and `100 − 1 × 35 = 65` is exactly the
floor the §4.3 invariant asserts. Widening the band changes nothing on that side. Changing either would
have moved the marketing harness, which is the regression guard for this work.

**Undershoot at 10/rung** is bounded from *above* by the different-track constant: the widest undershoot
the band admits is 7 rungs (entry vs C-level), and that candidate is still on the ladder the Riser asked
about, so it must outrank a role in an unrelated function — `100 − 7 × 10 = 30 > 20`. It is bounded from
*below* by having to keep separating. On the named pairs:

| pair | rungs below | before | after |
|---|---|---|---|
| Engineering Manager (4) vs CTO (8) | 4 | **0.0** | **60.0** |
| Senior SWE (3) vs Principal (5) | 2 | 50.0 | 80.0 |
| Staff (4) vs Director (6) | 2 | 50.0 | 80.0 |
| entry (1) vs C-level (8), the widest | 7 | 0.0 | 30.0 |

### 7.2 Same-track identity is floored at the different-track constant

The identical miscalibration exists on the overshoot side, and re-targeting (§7.3) makes it live: once the
cards are scored against Engineering Manager, the retained CTO card is a **four-rung overshoot**, costs
140, and clamps to zero — a role on the Riser's own ladder scoring below one in an unrelated function.
That is never true. Being on the asked-for track is evidence in itself.

So every same-track verdict — either direction — is floored at `trajectory_identity_wrong_track_score`.
This does not soften §4.3: the first rung the filter *rejects* is two above the ask, which is 30, still far
under the 65 `identity_min_carded` floor. The invariant test is unchanged and stays green.

### 7.3 When the reality check fires, the nearer goal becomes the effective target

The product decision, and what actually resolves the contradiction. When `requiresRealityCheck` is true and
the reality check has produced a **usable** `realisticNearestStep` (`_is_usable_nearer_step` — a placeholder
such as `'N/A'` or `'your next role'` is never an effective target), the cards are re-scored and re-ordered
against *that* role. The original ask is retained as long-term context, not as the matching target.

**Ordering.** Realism cannot simply run first: `assess_aspiration_realism(profile, catalog_items=merged_items)`
grounds its timeline estimate in the rows `_build_path_cards_with_merged` produced. So the pass is two-phase:

1. match against the stated target (unchanged);
2. run realism — and reflexion — with those rows as grounding;
3. if it fired with a usable nearer step that resolves to a taxonomy level, **re-score and re-order the
   already-retrieved candidates** against the nearer goal.

**No second retrieval.** A nearer goal is by construction on the way to the original target, so the right
candidates are usually already in the set — the Engineering Manager row was. That assumption is *measured*
rather than assumed: when the re-targeted set contains no candidate resolving to the nearer goal, the pass
emits `bff.paths.retarget_no_candidate` so the rate at which a second retrieval would actually be needed is
observable before one is built.

**Degradations, both to the original scoring.** If the nearer step is unusable, or does not resolve to a
taxonomy level, identity against it cannot be computed at all — the payload keeps the stated-target scoring
unchanged and records no re-target. Silence is not acceptable in either direction, so both emit an event.

**Visibility.** Re-targeting is never inferable only from the numbers. `realityCheck.effectiveTarget` names
the role the cards were scored against, `realityCheck.retargetedToNearerGoal` is the boolean, and every card
carries `scoredAgainst` (a role title). The frontend need not consume them yet.

**The original ask stays reachable.** A Riser told to aim for Engineering Manager still sees the CTO path —
as a four-rung overshoot of the effective target (identity floored at 20 by §7.2), present and selectable,
no longer the best match.

### 7.4 Acceptance

* the S3 card list carries no 0% card, and the recommended nearer goal is not the lowest-scoring card;
* with re-targeting, Engineering Manager is the best match and CTO is present but not best;
* **the marketing harness is unchanged** — `Marketing Analyst → Marketing Manager` triggers no reality
  check, so manager 77.5 / head 46.9 / gap 30.6 must not move. If those numbers shift, the re-target path is
  firing when it should not;
* the §4.3 filter/identity invariant test stays green.
