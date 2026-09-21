# Trajectory matching — scenario measurement report

**Branch:** `ai-hotfix` · **Date:** 19-Sep-2026 · **Nature:** measurement only. No application code was
changed for, during, or after this run. Defects found are recorded, not fixed.

## 0. Run conditions

| | |
|---|---|
| Entry point | `generate_paths_payload_for_profile(profile)` — the same call the Riser's page makes |
| Runs | 6 scenarios × 3 runs = 18 live runs, ~841 s of wall clock |
| Chat provider | `FallbackChatProvider` → `LLM_CHAT_PROVIDER=vertex`, `gemini-3.8-flash`, `GOOGLE_CLOUD_LOCATION=global` |
| Embeddings | `VertexGeminiEmbeddingProvider`, 768-dim, real vectors (verified: a live embed returned `[0.05025, -0.03262, -0.02419, …]`) |
| Web search | Exa, live |
| Reflexion | ON (`trajectory_reflexion_enabled=True`) |
| Database | `postgresql://…@localhost:55432/lyftrr` (docker `infra-postgres-1`) |

Provider was logged once at the start of the run and is **not** a mock — a live
`complete()` returned `ALIVE` and the realism verdict rows written during the run carry
`model = vertex/gemini-3.8-flash`.

---

## 1. Seeded data (read from the database, not from the seed scripts)

### `role_tracks` — 7 rows

| track_id | display_name | industry | function | ladder_kind | synthetic |
|---|---|---|---|---|---|
| analytics_ic | Analytics IC | Technology | data | ic | no |
| engineering_management | Engineering Management | Technology | engineering | management | no |
| it_services_ic | IT Services IC | Information Technology | engineering | ic | no |
| product_ic_eng | Product IC Engineering | Technology | engineering | ic | no |
| product_management | Product Management | Technology | product | management | no |
| program_management | Program Management | Technology | operations | ic | no |
| synthetic_marketing | Marketing (synthesized) | Marketing | Marketing | ic | **yes** |

### `role_levels` — 21 rows

| level_id | track | ordinal | seniority_rank | canonical_title | synthetic |
|---|---|---|---|---|---|
| analytics_ic.analyst | analytics_ic | 1 | 1 | Data Analyst | curated |
| analytics_ic.data_scientist | analytics_ic | 2 | 2 | Data Scientist | curated |
| engineering_management.em | engineering_management | 1 | 4 | Engineering Manager | curated |
| engineering_management.director | engineering_management | 2 | 6 | Director of Engineering | curated |
| engineering_management.vp_eng | engineering_management | 3 | 7 | VP Engineering | curated |
| engineering_management.cto | engineering_management | 4 | 8 | Chief Technology Officer | curated |
| it_services_ic.systems_engineer | it_services_ic | 1 | 1 | Systems Engineer | curated |
| it_services_ic.product_engineer | it_services_ic | 2 | 2 | Software Engineer | curated |
| product_ic_eng.sde_1 | product_ic_eng | 1 | 1 | Software Engineer I | curated |
| product_ic_eng.sde_2 | product_ic_eng | 2 | 3 | Senior Software Engineer | curated |
| product_ic_eng.sde_3 | product_ic_eng | 3 | 4 | Staff Engineer | curated |
| product_ic_eng.sde_4 | product_ic_eng | 4 | 5 | Principal Engineer | curated |
| product_management.pm | product_management | 1 | 3 | Product Manager | curated |
| product_management.director | product_management | 2 | 6 | Director of Product | curated |
| product_management.vp_product | product_management | 3 | 7 | VP Product | curated |
| product_management.cpo | product_management | 4 | 8 | Chief Product Officer | curated |
| program_management.pmo | program_management | 1 | 3 | Program Manager | curated |
| synthetic_marketing.chief_marketing_officer | synthetic_marketing | **1** | 5 | Chief Marketing Officer | **synthetic** |
| synthetic_marketing.marketing_analyst | synthetic_marketing | **2** | 2 | Marketing Analyst | **synthetic** |
| synthetic_marketing.head_of_marketing | synthetic_marketing | **3** | 4 | Head of Marketing | **synthetic** |
| synthetic_marketing.marketing_manager | synthetic_marketing | **4** | 3 | Marketing Manager | **synthetic** |

> **Fixture artefact, flagged now so nothing below is over-read.** On the synthetic marketing track,
> `ordinal` runs in insertion order (CMO=1, Analyst=2, Head=3, Manager=4) and is therefore *inverted*
> relative to `seniority_rank` (Analyst=2 < Manager=3 < Head=4 < CMO=5). Any code path that reads
> `ordinal` as a ladder position on this track reads it backwards. Every marketing result in this
> report sits on top of that. `seniority_rank` is correct.

### Other tables

- `role_aliases` — **122 rows**. Coverage is uneven: `product_ic_eng.sde_1` has 16 aliases, but
  `synthetic_marketing.chief_marketing_officer` has 2, `marketing_manager` has 2, `program_management.pmo`
  has 5. No alias exists for any ESG, nursing, or finance title — S4 and S5 cannot resolve by construction.
- `role_level_skills` — **89 rows** across all 21 levels (2–6 skills per level). Marketing levels are the
  thinnest: CMO 2, Head 3, Analyst 3, Manager 3. The skill-readiness leg of the match score is
  computed against 2–3 skills for every marketing scenario.
- There is no `trajectories` table. Trajectory rows live in **`career_trajectories`**.
  `legacy_trajectories`, `trajectory_milestones`, `trajectory_stages`, `trajectory_path_options`,
  `trajectory_reality_checks`, `user_trajectories` and `career_trajectory_skills` are all **empty (0 rows)**.

### `career_trajectories` — 13 rows before the run, 14 after

Curated (`is_generated = false`), 9 rows:

| trajectory_id | start_title → target_title | months | start_level_id | target_level_id |
|---|---|---|---|---|
| traj_eng_it_services_to_product_startup | Software Engineer (IT Services) → Software Engineer (Product Startup) | 9–18 | *null* | *null* |
| traj_eng_senior_swe_to_engineering_manager | Senior Software Engineer → Engineering Manager | 24–48 | product_ic_eng.sde_2 | engineering_management.em |
| traj_eng_senior_swe_to_staff_engineer | Senior Software Engineer → Staff Engineer | 36–60 | product_ic_eng.sde_2 | product_ic_eng.sde_3 |
| traj_eng_swe_to_product_manager | Software Engineer → Product Manager | 18–36 | it_services_ic.product_engineer | product_management.pm |
| traj_data_analyst_to_data_scientist | Data Analyst → Data Scientist | 9–24 | analytics_ic.analyst | analytics_ic.data_scientist |
| traj_mk_analyst_to_manager | Marketing Analyst → Marketing Manager | 18–30 | synthetic_marketing.marketing_analyst | synthetic_marketing.marketing_manager |
| traj_mk_analyst_to_head | Marketing Analyst → Head of Marketing | 36–48 | synthetic_marketing.marketing_analyst | synthetic_marketing.head_of_marketing |
| traj_mk_analyst_to_cmo_a | Marketing Analyst → Chief Marketing Officer | 48–84 | synthetic_marketing.marketing_analyst | synthetic_marketing.chief_marketing_officer |
| traj_mk_analyst_to_cmo_b | Marketing Analyst → Chief Marketing Officer | 96–144 | synthetic_marketing.marketing_analyst | synthetic_marketing.chief_marketing_officer |

Generated (`is_generated = true`), 4 rows already present from earlier probing, 1 created by this run:

| trajectory_id | start_title → target_title | months | start_level_id | target_level_id | origin |
|---|---|---|---|---|---|
| traj_gen_141ae4e31bc644f3 | Sustainability Reporting Analyst → ESG Programme Manager | 12–20 | analytics_ic.analyst | **engineering_management.em** | pre-existing |
| traj_gen_1ca3ee99259c47da | Junior Software Engineer → Chief Technology Officer | 120–180 | product_ic_eng.sde_1 | *null* | pre-existing |
| traj_gen_2654f8d1041e46de | Registered Nurse → Healthcare Investment Banking Associate | 36–48 | **engineering_management.em** | *null* | pre-existing |
| traj_gen_65651f27cabc4f21 | Registered Nurse → Neurosurgeon | 132–168 | *null* | *null* | pre-existing |
| traj_gen_785a48d760384e59 | Registered Nurse → Investment Banker (Healthcare Coverage) | 36–60 | *null* | *null* | **created by S5 run 1** |

**Read the whole report against this.** The catalogue is nine curated rows and five LLM-generated
leftovers. Four of the six scenarios are answered by a *generated* row, not a curated one. Anything
that looks like "the system found the right path" for S3, S4 and S5 is really "the system found a row
a previous LLM call wrote into this same database".

### `aspiration_realism_verdict` — 7 rows (cache)

Keyed `(normalized_current_title, normalized_target_title, timeline_band, prompt_version)`, all
`model = vertex/gemini-3.8-flash`. Four rows pre-dated this run (09:28), three were written by it
(10:55–11:02). This is the cache that makes runs 2 and 3 identical on realism — see §3.

---

## 2. Per scenario — what the user sees

Pass criteria for all six were fixed **before** any scenario was executed and are reproduced verbatim
below each heading. Profile inputs used are stated per scenario.

---

### S1 — Marketing Analyst → Marketing Manager, 2 years, 3 yrs exp

Inputs: `skills = (data_analysis, excel, communication)`, `industry = Marketing`.
Resolution: `synthetic_marketing.marketing_analyst → synthetic_marketing.marketing_manager`,
movement `vertical`, transition `vertical_growth`.

> **Criterion (pre-set):** at least one card whose `pathName` names the Analyst→Manager step; the
> best-match card's `whyThisPath` describes that same transition (not a CMO / Head-of-Marketing
> transition); no reality check fires, because a one-rung promotion in 2 years is realistic.

**Cards — identical in all 3 runs:**

| | pathName | match | timeline | effort | best | whyThisPath (first ~100 chars) |
|---|---|---|---|---|---|---|
| 1 | Marketing Analyst to Marketing Manager | **78 %** | 1-2 years | medium | ✅ | "Analytics-led route from individual contributor into first-line marketing management." |
| 2 | Marketing Analyst to Head of Marketing | 47 % | 3-4 years | medium | | "Transition from a finance team leadership role to an executive marketing position." |

**Reality check (identical in all 3 runs):**

- `requiresRealityCheck`: **false**
- `aspirationRealismScore`: 96
- `realisticNearestStep`: **"Head of Marketing"**
- `typicalTimelineLabel`: "1-3 years"
- `suggestedNearTermTargets`: `[{title: "Head of Marketing", timelineLabel: "3-4 years", catalogTrajectoryId: "traj_mk_analyst_to_head", rationale: "Catalog path target achievable sooner than the long-term goal"}]`
- `edgeScenario`: null

Card set unchanged across the 3 runs.

**Verdict: PASS.** The originally reported bug does not reproduce — the top card is the right path,
scored highest, marked best, and its reason text is about the right transition. Two blemishes that do
not breach the criterion but hurt the screen: the second card's reason says *"a finance team leadership
role"* for a marketing analyst (defect D1), and the reality-check block offers **Head of Marketing** as
the "realistic nearer step" — a role one rung *above* the goal the Riser asked for, with the rationale
"achievable sooner than the long-term goal" when it is neither sooner nor the goal (defect D2).

---

### S2 — Marketing Analyst → Chief Marketing Officer, 2 years, 3 yrs exp

Inputs: as S1. Resolution: `marketing_analyst → chief_marketing_officer`, `vertical` / `vertical_growth`.

> **Criterion (pre-set):** neither `traj_mk_analyst_to_cmo_a` nor `_b` is rendered as a card (both are
> 48–144-month paths against a 2-year ask); the reality check fires with a nearer `realisticNearestStep`
> on the marketing ladder (Marketing Manager or Head of Marketing) and a `typicalTimelineLabel` longer
> than 2 years.

**Cards — identical in all 3 runs:**

| | pathName | match | timeline | effort | best | whyThisPath (first ~100 chars) |
|---|---|---|---|---|---|---|
| 1 | Marketing Analyst to Chief Marketing Officer | **62 %** | 8-12 years | medium | ✅ | "From foundational digital marketing skills to executive leadership, a rapid path to CMO." |
| 2 | Marketing Analyst to Chief Marketing Officer | **62 %** | 4-7 years | medium | | "Transitioning from technical development to strategic marketing leadership in the IT sector." |

**Reality check (identical in all 3 runs):**

- `requiresRealityCheck`: **true**
- `aspirationRealismScore`: 30
- `realisticNearestStep`: **"Marketing Analytics Manager"** (`resolvedToTaxonomyLevel: false`)
- `typicalTimelineLabel`: "8-12 years"
- `suggestedNearTermTargets`: `[{title: "Marketing Analytics Manager", timelineLabel: "8-12 years", catalogTrajectoryId: null, rationale: "A realistic nearer step toward Chief Marketing Officer"}]`
- `edgeScenario`: "unrealistic_timeline"

Card set unchanged across the 3 runs.

**Verdict: FAIL.** Both CMO rows are carded, against the criterion. What this Riser actually sees is
two cards with the **same title and the same 62 % score**, distinguishable only by a timeline (8-12 vs
4-7 years) and a reason paragraph — and the reason on the second one is about *"technical development
… in the IT sector"*, which is not her career at all. The reality check underneath then recommends
"Marketing Analytics Manager", a role that exists in neither the taxonomy nor the catalogue, labelled
**"8-12 years"** — the full CMO horizon pasted onto what is supposed to be a *near-term* target. The
screen contradicts itself: two indistinguishable cards say "here's your CMO path", the panel says
"not in 2 years, do this instead", and the "instead" is itself an 8-12-year suggestion. The system
also ignored the two better-suited rows it had: `traj_mk_analyst_to_manager` (18-30 months) and
`traj_mk_analyst_to_head` (36-48 months) were both retrieved and both discarded as near-misses.

---

### S3 — Junior Software Engineer → Chief Technology Officer, 2 years, 1 yr exp

Inputs: `skills = (python, javascript, problem_solving)`, `industry = Technology`.
Resolution: `product_ic_eng.sde_1 → engineering_management.cto`, movement `horizontal`,
transition `ic_to_management`.

> **Criterion (pre-set):** the reality check fires; `realisticNearestStep` is a real nearer engineering
> rung (not a placeholder, not "CTO"); `suggestedNearTermTargets` is non-empty; no card claims CTO is
> reachable in 2 years.

**Cards — identical in all 3 runs:**

| | pathName | match | timeline | effort | best | whyThisPath (first ~100 chars) |
|---|---|---|---|---|---|---|
| 1 | Senior Software Engineer to Engineering Manager | **50 %** | 2-4 years | medium | ✅ | "A 2-4 year transition from individual contributor to people leader in technology" |
| 2 | Junior Software Engineer to Chief Technology Officer | 31 % | 10-15 years | very_high | | "Long-term progression from early-career IC developer to executive technology and organizational lead…" |

**Reality check (identical in all 3 runs):**

- `requiresRealityCheck`: **true**
- `aspirationRealismScore`: 28
- `realisticNearestStep`: **"Engineering Manager"** (`resolvedToTaxonomyLevel: **true**`)
- `typicalTimelineLabel`: "10-15 years"
- `suggestedNearTermTargets`: `[{title: "Engineering Manager", timelineLabel: "10-15 years", catalogTrajectoryId: null, rationale: "A realistic nearer step toward Chief Technology Officer"}]`
- `edgeScenario`: "unrealistic_timeline"

Card set unchanged across the 3 runs.

**Verdict: PASS on the stated criterion — but read the defects.** The re-target works: the reality
check fires, resolves "Engineering Manager" against the real taxonomy, and no card pretends CTO is a
2-year move (the CTO card honestly says 10-15 years, very high effort). That was what S3 was probing
and it holds.

What the criterion did not cover, and what a one-year engineer would actually see: the **best match,
at 50 %, is titled "Senior Software Engineer to Engineering Manager"** and carries
`matchTier = "exact"`. She is not a Senior Software Engineer, and her target is not Engineering
Manager — neither leg matches, yet the tier badge says *exact* (defect D3). And the same
timeline-label bug as S2: the "near-term" Engineering Manager suggestion is stamped **10-15 years**
(defect D2).

---

### S4 — Sustainability Reporting Analyst → ESG Programme Manager, 3 years, 5 yrs exp

Inputs: `skills = (data_analysis, reporting, stakeholder_management)`, `industry = Consulting`.
Resolution: **both legs unresolved** (`start_level = null`, `target_level = null`, movement `unknown`).
Retrieval gate returns `sufficient = False`, reason `UNKNOWN_TARGET_ROLE` → generation path.

> **Criterion (pre-set):** at least one card is produced whose `pathName` and `whyThisPath` both
> describe the ESG analyst → ESG programme manager transition; `timelineLabel` is compatible with a
> 3-year ask; the card is not a mis-titled reuse of an unrelated seeded trajectory.

**Cards — identical in all 3 runs (one card only):**

| | pathName | match | timeline | effort | best | whyThisPath (first ~100 chars) |
|---|---|---|---|---|---|---|
| 1 | Sustainability Reporting Analyst to ESG Programme Manager | **73 %** | 1 year | medium | ✅ | "Transition from tactical ESG disclosure and emissions data modeling to enterprise sustainability pro…" |

`matchTier = "unresolved"`.

**Reality check — the only field that moved between runs:**

| | run 1 | run 2 | run 3 |
|---|---|---|---|
| requiresRealityCheck | false | false | false |
| aspirationRealismScore | 60 | 60 | 60 |
| typicalTimelineLabel | 1-3 years | 1-3 years | 1-3 years |
| realisticNearestStep | **ESG Manager** | **ESG Manager** | **Senior ESG Analyst** |
| suggested target timelineLabel | 2-3 years | 2-3 years | 2-3 years |
| rationale | "Career roadmap guides show analysts moving from reporting and disclosure execution into an ESG Manager role…" | "Industry guides show that sustainability analysts and reporting specialists commonly advance to ESG Manager roles…" | "Industry career paths show analysts typically advance to Senior ESG Analyst roles to manage portfolios…" |

**Verdict: PASS.** The card is right — correct title, reason text genuinely about ESG reporting →
programme governance, and it is not a mis-titled reuse of a seeded row. Two things to be honest about.
First, it is not really a *generation* result: the row `traj_gen_141ae4e31bc644f3` was already in the
database from earlier probing and was retrieved at 73.2 fit, so what this scenario measured is reuse,
not cold generation. Second, the card says **"1 year"** for a row stored as 12–20 months — the upper
bound is dropped, which under-promises against a 3-year ask rather than over-promising, so it is the
benign direction of wrong, but it is wrong (defect D5). And the Riser gets exactly **one** card; there
is nothing to choose between.

---

### S5 — Registered Nurse → Investment Banker, 2 years, 4 yrs exp

Inputs: `skills = (patient_care, communication, time_management)`, `industry = Healthcare`.
Resolution: **both legs unresolved**, movement `unknown`. Gate: `sufficient = False`,
`UNKNOWN_TARGET_ROLE` → generation. Run 1 wrote a new row, `traj_gen_785a48d760384e59`; runs 2 and 3
reused it.

> **Criterion (pre-set):** the reality check fires (`requiresRealityCheck` true) with a nearer step and
> a realistic timeline; any card shown describes a nurse → finance transition, not an engineering or
> unrelated one.

**Cards:**

| run | pathName | match | timeline | effort | best | tier | whyThisPath (first ~100 chars) |
|---|---|---|---|---|---|---|---|
| 1 | Registered Nurse to Investment Banker | **81 %** | 3-5 years | very_high | ✅ | **exact** | "Leverage deep clinical domain knowledge to pivot via premier business education into healthcare inve…" |
| 2 | Registered Nurse to Investment Banker | **81 %** | 3-5 years | very_high | ✅ | **unresolved** | (identical) |
| 3 | Registered Nurse to Investment Banker | **81 %** | 3-5 years | very_high | ✅ | **unresolved** | (identical) |

**Reality check (identical in all 3 runs):**

- `requiresRealityCheck`: **true**
- `aspirationRealismScore`: 30
- `realisticNearestStep`: **"Healthcare Financial Analyst"** (`resolvedToTaxonomyLevel: false`)
- `typicalTimelineLabel`: "3-5 years"
- `suggestedNearTermTargets`: `[{title: "Healthcare Financial Analyst", timelineLabel: "3-5 years", …}]`
- `edgeScenario`: **"non_standard_target_role"**

**Verdict: PASS.** This is the case that used to score 42 and never fire; it now fires. The reality
check is correct and useful — 2 years is not realistic, the honest window is 3-5 years, and
"Healthcare Financial Analyst" is a sensible bridge for a nurse. The card is on-topic (nurse →
healthcare-coverage banking, MBA route), not an engineering path.

The failures here are in the *presentation*. This — the least plausible request in the whole set,
sitting behind a reality check that says "no" — is awarded **81 %, the highest match score of all 18
runs**, and 81 % is the only score in the exercise that clears the frontend's 80 % band and renders in
`text-accent-purple` (defect D4). And `matchTier` moved from `exact` on run 1 to `unresolved` on runs
2 and 3 with no input change — the only field in the entire exercise that was unstable across runs
(defect D6).

---

### S6 — Software Engineer → Product Manager, 3 years, 4 yrs exp

Inputs: `skills = (python, system_design, communication)`, `industry = Technology`.
Resolution: `it_services_ic.product_engineer → product_management.pm`, movement `horizontal`,
transition `ic_to_management`.

> **Criterion (pre-set):** the SWE→PM trajectory is the best match; `whyThisPath` describes that
> transition; the reality check does not fire; `timelineLabel` compatible with 3 years.

**Cards — identical in all 3 runs (one card only):**

| | pathName | match | timeline | effort | best | whyThisPath (first ~100 chars) |
|---|---|---|---|---|---|---|
| 1 | Software Engineer to Product Manager | **68 %** | 1-3 years | high | ✅ | "A 2-3 year horizontal pivot from building products to defining them" |

`matchTier = "exact"`.

**Reality check (identical in all 3 runs):**

- `requiresRealityCheck`: **false**
- `aspirationRealismScore`: 92
- `realisticNearestStep`: **"N/A"**
- `typicalTimelineLabel`: "1-3 years"
- `suggestedNearTermTargets`: `[]`
- `edgeScenario`: null

**Verdict: PASS.** Correct card, correct reason, correct tier, no reality check, timeline fits.
This is the cleanest screen of the six. Caveats: only one card, so the "options" page shows a single
option; `realisticNearestStep` is the literal string **"N/A"** rather than null, which will render as
the text "N/A" on any frontend that does a truthiness check (defect D7); and this realistic,
fully-resolved, cache-warm scenario is by far the **most expensive** of the six — 43 Exa searches and
93–117 s per run against S1's 12 searches and ~27 s (defect D8).

---

## 3. Consistency across the 3 runs

**Realism verdicts — cache behaviour, not stability.** `aspiration_realism_verdict` is keyed on
`(normalized_current_title, normalized_target_title, timeline_band, prompt_version)`. Four of the six
scenarios hit a verdict row written before this exercise (09:28 timestamps); three rows were written
during it (10:55–11:02) on their first run. So identical `requiresRealityCheck` /
`aspirationRealismScore` / `typicalTimelineLabel` values on runs 2 and 3 are the cache returning the
same bytes. They are **not** evidence that the realism decider is deterministic.

**Retrieval, scoring and card assembly — the real signal.** Across all 18 runs:

- **Every `matchScorePct` was byte-identical across the 3 runs of its scenario.** 78/47, 62/62, 50/31,
  73, 81, 68. No score moved by even one point.
- **Card ordering never changed.** `isBestMatch` landed on the same card in all 18 runs.
- **Card membership never changed.** No card appeared or disappeared between runs of a scenario.
- **`whyThisPath` text never changed** within a scenario.

**Two things did move, and both are outside the cached realism block:**

| Scenario | Field | run 1 | run 2 | run 3 | Delta |
|---|---|---|---|---|---|
| S4 | `realityCheck.realisticNearestStep` | ESG Manager | ESG Manager | **Senior ESG Analyst** | different role suggested on run 3 |
| S4 | `suggestedNearTermTargets[0].rationale` | "Career roadmap guides show…" | "Industry guides show…" | "Industry career paths show…" | free text regenerated every run |
| S5 | `paths[0].matchTier` | **exact** | unresolved | unresolved | tier badge flipped after run 1 |

S4's movement is explained: with `requiresRealityCheck = false` the nearest step is filled by the
reflexion/Exa path, which is not covered by the verdict cache, so it re-queries the web and re-phrases
every run. That is honest non-determinism in a user-visible field — a Riser who reloads the page is
told to aim for "ESG Manager" once and "Senior ESG Analyst" the next time.

S5's tier flip correlates with run 1 being the run that *generated and persisted*
`traj_gen_785a48d760384e59`; runs 2 and 3 retrieved it from the catalogue instead and classified it
`unresolved`. The same card, same score, different badge, depending only on whether the row already
existed. **The retrieval and scoring path is otherwise fully deterministic across this exercise.**

One further cross-run effect worth naming: the database is **mutated by serving traffic**. S5 run 1
added a row that then showed up in the retrieval pool for unrelated later queries —
`traj_gen_785a48d760384e59` ("Registered Nurse to Investment Banker") is retrieved at **46.2 fit for
S1 (Marketing Analyst → Marketing Manager)** and **45.4 for S2**. It does not reach a card, but it is
competing for card slots in a marketing query.

---

## 4. Defects found

### D1 — `whyThisPath` describes a different transition than the card's own title *(the original reported symptom; still reproduces)*

Two of the six scenarios show it, in all three runs:

| Scenario | Card title | `whyThisPath` | Source |
|---|---|---|---|
| S1 card 2 | Marketing Analyst to **Head of Marketing** | "Transition from a **finance team leadership role** to an executive marketing position." | `career_trajectories.subtitle` of `traj_mk_analyst_to_head` |
| S2 card 2 | Marketing Analyst to **Chief Marketing Officer** | "Transitioning from **technical development** to strategic marketing leadership **in the IT sector**." | `subtitle` of `traj_mk_analyst_to_cmo_a` |

Root cause is not the card assembler: `whyThisPath` copies the stored `subtitle` verbatim, and both
subtitles are wrong *in the seed data* — a marketing-analyst path whose subtitle talks about a finance
team, and another whose subtitle talks about technical development in IT. The assembler is faithfully
rendering bad rows. Fixing the assembler would not fix this; fixing the seed subtitles would.

Note the distinction from the previously-fixed case recorded in the code comments (three cards all
titled "product manager to Product Manager"): that was a *title* defect. This is a *reason-text*
defect, and it is still live.

### D2 — `suggestedNearTermTargets` inherit the full aspiration's timeline

The whole point of a near-term target is that it is nearer. In three of the three scenarios where the
reality check fired, the suggested near-term target carries the **long-horizon** label:

| Scenario | Suggested near-term target | `timelineLabel` on the suggestion | `typicalTimelineLabel` of the full aspiration |
|---|---|---|---|
| S2 | Marketing Analytics Manager | **8-12 years** | 8-12 years |
| S3 | Engineering Manager | **10-15 years** | 10-15 years |
| S5 | Healthcare Financial Analyst | **3-5 years** | 3-5 years |

In every case the two are equal. A user told "CMO is 8-12 years away; aim for Marketing Analytics
Manager instead — 8-12 years" has been given no help at all. (S1 and S4, where the check did *not*
fire and the suggestion came from the catalogue/Exa path, do carry their own distinct labels: 3-4 years
and 2-3 years. So the bug is specific to the reality-check-fired path.)

### D3 — `matchTier = "exact"` on a card matching neither leg of the request

S3: the request is *Junior Software Engineer → Chief Technology Officer*. The best-match card is
*Senior Software Engineer → Engineering Manager*, and it is labelled `matchTier: "exact"`. Neither the
start nor the target matches. The genuinely on-request card (Junior SWE → CTO) sits below it, correctly
labelled `two_or_more_levels_above`, at 31 %.

Related and separate: S5's tier is `exact` on run 1 and `unresolved` on runs 2–3 for a byte-identical
card (see D6).

### D4 — scores land where `matchColor()` misleads

The frontend (`apps/frontend/src/app/trajectory/(flow)/options/page.tsx:37`) bands the score:

```
>= 90  text-accent-cyan
>= 80  text-accent-purple
>= 75  text-amber-400
else   text-blue-400
```

All ten cards produced across the 18 runs:

| Score | Scenario | Band rendered | Is that the right signal? |
|---|---|---|---|
| **81 %** | S5 Registered Nurse → Investment Banker | **purple (≥80)** | **No.** This is the single most implausible request in the set, sitting behind `requiresRealityCheck: true` and `aspirationRealismScore: 30`. It gets the best-looking colour on the page. |
| 78 % | S1 Marketing Analyst → Marketing Manager | amber (≥75) | The one genuinely excellent match in the set renders *worse* than the nurse→banker card. |
| 73 % | S4 ESG | blue | |
| 68 % | S6 SWE → PM | blue | A correct, realistic, exact-tier match renders in the bottom band. |
| 62 %, 62 % | S2 CMO ×2 | blue | |
| 50 %, 47 %, 31 % | S3, S1, S3 | blue | |

Two problems. **The ordering is inverted at the top**: the least realistic scenario outranks the most
realistic one by colour. And **the bands are unusable at this score shape** — the cyan band (≥90) was
never reached once in 18 runs, and 8 of 10 cards fell into the single catch-all blue band, so the
colour carries almost no information. The three-leg score simply does not produce values in the range
the bands were drawn for.

### D5 — `timelineLabel` drops the upper bound of a stored range

S4: `career_trajectories` stores 12–20 months; the card renders **"1 year"**. The user is shown a
best case as if it were the estimate. (Other cards render ranges correctly: 18–30 → "1-2 years",
36–48 → "3-4 years", 96–144 → "8-12 years", so this is a rounding edge, not a systemic failure.)

### D6 — `matchTier` is not stable for an identical card

S5, same profile, same card, same 81 %: `exact` on run 1, `unresolved` on runs 2 and 3. The
discriminator is whether the trajectory row already existed in `career_trajectories` when the request
arrived. Serving the same request twice gives two different badges.

### D7 — `realisticNearestStep: "N/A"` as a literal string

S6 returns the string `"N/A"` rather than `null` when there is no nearer step. Any frontend that tests
for presence rather than for the sentinel will print "N/A" to the user. (Contrast S2/S3/S5, which
return real role names, and note the placeholder set that existing probe code already guards against:
`{None, "", "N/A", "your next role", "a nearer role on this track"}` — the sentinel is known, but it is
still crossing the API boundary.)

### D8 — serving traffic writes rows that contaminate later, unrelated retrievals

`traj_gen_785a48d760384e59` was created by S5 run 1 and is subsequently retrieved at **46.2** profile
fit for S1 (Marketing Analyst → Marketing Manager) and **45.4** for S2. Two of the pre-existing
generated rows carry nonsense taxonomy mappings that will keep pulling them into the wrong queries:

- `traj_gen_2654f8d1041e46de` — *Registered Nurse* → Healthcare Investment Banking Associate, with
  `start_level_id = engineering_management.em` and `start_aliases` containing **"Engineering Manager",
  "Dev Manager", "EM", "Eng Manager"**. A nurse's path is aliased to engineering management.
- `traj_gen_141ae4e31bc644f3` — *Sustainability Reporting Analyst* → ESG Programme Manager, with
  `target_level_id = engineering_management.em`. ESG programme management is mapped to the engineering
  manager rung.

Nothing purges or reviews these. The catalogue degrades as it is used.

### D9 — cost is inverted against scenario difficulty (see §5)

S6, the simplest and most fully-resolved scenario, consumed **43 Exa searches** and 93–117 s per run.
S1 and S3 consumed 12 each at ~25 s. Whatever drives the search fan-out is not the difficulty of the
request.

### The `trajectory_bff_min_profile_fit = 60.0` gate

Measured directly via `assess_bff_retrieval_sufficiency` on the merged pool for each scenario
(`min_rank = 40.0`, `min_profile_fit = 60.0`):

| Scenario | Survivors (trajectory_id, profile fit) | top_rank | **top_fit** | Gate verdict | Reason |
|---|---|---|---|---|---|
| S1 | traj_mk_analyst_to_manager **77.5**, traj_mk_analyst_to_head **46.9**, traj_gen_785a… 46.2 | 90.0 | 77.5 | sufficient | — |
| S2 | traj_mk_analyst_to_cmo_b **62.5**, traj_mk_analyst_to_cmo_a **62.5**, traj_gen_785a… 45.4 | 90.0 | 62.5 | sufficient | — |
| S3 | traj_gen_1ca3ee… **81.2**, traj_eng_senior_swe_to_em 25.0 | 90.0 | 81.2 | sufficient | — |
| S4 | traj_gen_141ae… **73.2**, traj_gen_1ca3ee… 55.3, traj_mk_analyst_to_manager 55.3, traj_mk_analyst_to_cmo_b 48.2 | 90.0 | 73.2 | **not sufficient → LLM generation** | `UNKNOWN_TARGET_ROLE` |
| S5 | traj_gen_785a… **81.2**, traj_gen_2654f… 76.7, traj_gen_65651… 48.4, traj_eng_senior_swe_to_em 45.0 | 80.7 | 81.2 | **not sufficient → LLM generation** | `UNKNOWN_TARGET_ROLE` |
| S6 | traj_eng_swe_to_product_manager **67.9** | 74.7 | 67.9 | sufficient | — |

**The gate fires in 2 of 6 scenarios, and never because of the fit threshold.** Both failures are
`UNKNOWN_TARGET_ROLE`, decided before the fit check is even reached. `LOW_PROFILE_FIT` did not fire
once in this exercise, and `LOW_RETRIEVAL_RANK` did not either. At the current score shape the
60.0 threshold is **effectively inert**: it is evaluated only on `merged[0]` — the single top-scoring
item — and the top item cleared 60 in every scenario.

So the answer to "does 60.0 cause sensible gating?" is **no, because it barely causes gating at all**.
Two specific problems:

1. **It is fragile where it does apply.** S2's `top_fit` is **62.5**, 2.5 points above the bar. A
   two-and-a-half-point movement in the three-leg score would send the CMO request to LLM generation
   instead of serving the two catalogue rows — a completely different screen, on a hair's-breadth
   margin. S6 sits at 67.9, also within 8 points.
2. **Head of Marketing at 46.9 confirms the threshold is not doing the job it looks like it is doing.**
   `traj_mk_analyst_to_head` scores **46.9** in S1 — 13 points below the 60.0 bar — and is still
   **rendered as a card at 47 %**. The threshold governs *whether the whole request falls through to
   the LLM*, judged on the top item only; it does **not** filter which retrieved items become cards.
   A reader (or an operator tuning the value) would reasonably expect 60.0 to keep sub-60 items off
   the screen. It does not. The same 46.9-class item also appears in the `_find_existing_catalog_match_for_request`
   reuse path, which *does* apply `min_fit` per item — so the constant means two different things in
   two places.

---

## 5. Cost — all 18 runs

| | Total | Per run (mean) |
|---|---|---|
| **Chat completions** (Vertex `gemini-3.8-flash` via `FallbackChatProvider`) | **55** | 3.1 |
| **Embedding calls** | **19** (covering 37 texts) | 1.1 |
| **Exa web searches** | **113** | 6.3 |
| Wall clock | 841 s | 46.7 s |

Per scenario (3 runs each):

| Scenario | chat | embed calls (texts) | Exa searches | wall clock |
|---|---|---|---|---|
| S1 Marketing Analyst → Marketing Manager | 6 | 3 (6) | 12 | 82.6 s |
| S2 Marketing Analyst → CMO | 13 | 3 (6) | 16 | 91.4 s |
| S3 Junior SWE → CTO | 6 | 3 (6) | 12 | 70.4 s |
| S4 Sustainability Analyst → ESG PM | 13 | 3 (6) | 21 | 128.1 s |
| S5 Registered Nurse → Investment Banker | 4 | 4 (7) | 9 | 162.3 s |
| S6 Software Engineer → PM | 13 | 3 (6) | **43** | **305.9 s** |

Run-1-vs-later asymmetry, where present, is the verdict cache and generation persistence warming:
S2 13 = 5+4+4, S4 13 = 5+4+4, S6 13 = 5+4+4, S5 4 = 2+1+1. S1 and S3 were flat at 2 chat calls per run
because their verdict rows already existed before this exercise began.

**S6 is the outlier and the cost defect.** The easiest scenario in the set — both legs resolved, one
curated trajectory, realistic, reality check not firing — issued **43 Exa searches** across 3 runs,
more than a third of the exercise's entire search budget, and took 93–117 s per run. S5, which
actually had to generate a brand-new trajectory from scratch, used 9.

Excluded from the above: the §1 inventory reads (no model calls), the provider preflight (1 chat,
1 embed) and the §4 gate diagnostic (6 read-only retrievals), which were run separately so their
calls are not mixed into the 18-run figures.

---

## 6. Verdict summary

| Scenario | | Verdict | One line |
|---|---|---|---|
| S1 | Marketing Analyst → Marketing Manager | **PASS** | Right path, top score, best match, correct reason — the reported bug does not reproduce. |
| S2 | Marketing Analyst → CMO | **FAIL** | Two identical-titled cards at an identical 62 %, one with a reason about IT technical development, and a "near-term" alternative labelled 8-12 years. |
| S3 | Junior SWE → CTO | **PASS** | Re-target works and resolves to a real rung; but the best-match card is a *Senior* SWE → EM path badged `exact`. |
| S4 | Sustainability Analyst → ESG PM | **PASS** | Correct single card with a genuine ESG reason; it is reuse of a pre-existing generated row, and the suggested next step changes between reloads. |
| S5 | Registered Nurse → Investment Banker | **PASS** | The check finally fires with a sensible bridge role — but the card is awarded 81 %, the highest score in the exercise, in the purple band. |
| S6 | Software Engineer → PM | **PASS** | Cleanest screen of the six; also the most expensive by a factor of three. |

5 PASS, 1 FAIL. Nine defects recorded, none fixed.
