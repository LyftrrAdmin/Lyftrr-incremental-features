# Lyftrr · Technical Approach — Gap Analysis

**Internal Review** · June 2026

---

## Overview

# Gap Analysis: Technical Approach vs Platform Requirements

This document identifies the areas in the current technical approach document (Revised Technical Approach, v2) that are either absent, incomplete, or unclear when measured against the Platform Requirements Blueprint. Each gap is described with concrete examples to illustrate why it requires attention. This document should be read alongside the Platform Requirements Blueprint, which defines the full scope of what the platform must deliver.

> **Internal review note —** The Revised Technical Approach v2 is scoped to the Unified Intelligence layer only (6 topics). The client is comparing it against a 10-topic Platform Blueprint. Several "Not addressed" claims reflect items covered in other documents (original Technical Approach, specs 001–007, PI plan, AI capabilities inventory) rather than true implementation gaps. Internal verdicts and references are shown per gap below. "Built today" is grounded in the `ai-capabilities-inventory.md` code verification (2026-06-23) and the AI engineer's proposal (Jun 2026). **New capability (Jun 2026):** `app/search/` — web search integration (DuckDuckGo default, SearXNG optional) is live in `apps/AI`; underpins salary grounding (Gap 14) and guardrail validation (Gap 2).

### Scope

The technical approach document covers six areas: Overview & Flow, Skills & Trajectories, Baseline Questionnaire, Milestones & Activities, Reputation, and Skill-Based Matching. The Platform Requirements Blueprint covers ten: Vision, User Journey, Progressive Profiling, Trajectory Engine, Adaptive Roadmap, Expert Layer, AI Impact, Edge Cases, Engagement, and Requirements Summary.

The gap areas below represent capabilities defined in the Blueprint that either have no corresponding coverage in the technical approach, or where the coverage is insufficient to meet the stated requirement.

### Summary

| Gap Area | Client Status | Built Today | Remaining Gap (Incremental) | Internal Tag |
|---|---|---|---|---|
| **1. Trajectory retrieval** | Not addressed | Hybrid retrieval live (lexical + dense RRF + movement classification + retrieval gate + LLM on-miss). When two role profiles are known but no direct trajectory connects them, both are passed to the LLM fallback for composition — all 4 Blueprint retrieval steps covered. | — | Doc gap |
| **2. LLM fallback guardrails** | Partial · adjustments | Two-agent architecture (generation + reflection/verification) implemented. Needs further testing. | Confirm the formal 6-check validator (⚑). Proposed: **tiered confidence** — guardrail outcome + provenance + grounded match score → fail-closed / `ai_assisted` / `data_grounded` / `curated`. One classifier that also delivers Gap 7's label and the "no reliable data" UX. | Partial · ⚑ + tiered confidence |
| **3. KB growth pipeline** | Underspecified¹ · needed · fix proposed | Self-growing loop closed: LLM writes new catalog row on every retrieval miss (`trajectory_catalog_fallback.py`), served immediately on next request. | AI/backend: `status` column + demand summary (small). Client-side UX gap: how AI trajectories are shown, a simple promote view, where the summary surfaces. | Partial · UX gap |
| **4. Reality calibration** | Underspecified¹ · needed · fix proposed | Level distance computable, movement classification scores domain-switch complexity, QA covers extreme jumps — i.e. the signals to *ground* a realism judgment. | Both the realism mechanism and the UX journey are underspecified: no agreed "X levels in Y years" threshold — we can only ground to existing/similar trajectory data; further guardrails need client spec. Incremental build we propose: long-term roadmap + roadmap stacking. Linked to Gap 13. | Underspecified · incremental: roadmap stacking |
| **5. Multiple trajectory options** | Not addressed | Up to 4 path cards live (`MAX_PATH_CARDS=4`): match %, salary, ROI, effort, timeline. See `bff_trajectory_catalog.py`. | Structured tradeoff comparison UI (difficulty, AI impact per option, gains vs trade-offs). UI design item. | Not a gap |
| **6. Bridge role paths** | Partial · simple fix proposed | Domain-switch detection (`movement_classify.py`). | Simple fix: grounded bridge composition — pass top-K similar trajectories into the existing fallback LLM (same mechanism as Gap 1) + prompt for intermediate roles, validated by the Gap 2 reflection pass. Full market-validated multi-hop graph deferred → CR. | Partial · grounded bridge composition |
| **7. Confidence transparency** | Partial · adjustments | `trajectory_bff_llm_fallback` flag in path card response distinguishes catalog vs LLM-generated paths. | The Curated / Data-Grounded / AI-Assisted label is the **output of the Gap 2 tiered-confidence classifier** — not a separate mechanism. Just surface `source_confidence` on the payload + render the badge (`curated` provenance-gated). | Partial · via Gap 2 classifier |
| **8. AI impact cross-cutting** | Insufficient · genuine CR (with offered wins) | `ai_automation_risk: text` on role profiles. | Immediate wins: surface role AI risk on path card + proactive high-risk warning + feed current/target role risk into existing BARS generation to prioritise AI-augmented anchors (role-level, not per-skill). Genuine CR: activity-level AI tools, per-skill value deltas, quarterly refresh. | New scope · CR |
| **9. Progressive profiling** | Partial · functional design pending | Questionnaire captures intent (T2) + execution constraints (T3: hours/week, budget) + BARS; resume pre-fill live. The 6 phases mostly map to other gaps. | Data model exists; the **functional requirement — what to capture at each phase and when (triggers)** — is not detailed. Net-new build is phase 3 (post-selection constraint screen + salary-dip tolerance). Phases 4/5/6 owned by Gaps 12/4/11. Not a data-model gap. | Partial · functional (what/when) |
| **10. Learning resource layer** | UX + data dependency | Activity scaffold + trajectory-driven fetch already pulls everything from the trajectory as needed — no missing fetch mechanism. | Single mechanism: resources in KB → runtime fetch → web-search fallback that persists back (auto-grows, no runtime-search-every-time). Two population options (web-grounded / curated content) write the same KB. Real gap = UX (how resources surface) + data dependency (populate KB; curated quality = content-ops CR). | Data + UX dependency |
| **11. Expert session → roadmap** | Partial · reuses activity model | Distinct from matching (already covered). Session feedback + reputation designed; the *designed* `trajectory_activities` model already supports adding skill-tagged activities to a milestone during personalization. | Ask Lifter to list actions post-session (not inferred) → skill-tag via the existing activity derivation → insert against current milestone. Net-new: `source: lifter` + `recommended_by` + accept/dismiss state + the Lifter form. Deferred: automated transcription/action-inference + flywheel (repeat advice → default catalog activity). | Partial · activity-model reuse |
| **12. Engagement cadence** | Planned · Pulse (functional design + UX pending) | "This Week" curation live (3 actions). Pulse worker **service + high-level technical design** is done and planned to implement. | Functional design not detailed — what insights, at what cadence, what exact outputs; whether flows end at insight or drive user action; monthly pulse input-vs-output; stall thresholds. **No Pulse UX yet.** Not a gap — functional design + UX, then build. | Planned · functional+UX pending |
| **13. Edge case handling** | Underspecified¹ · needed · fix proposed | 24-case QA matrix + detection (movement classify, retrieval gate, two-agent fallback). Each of the 7 edge cases already maps to an existing/in-progress mechanism (Gaps 1, 2, 4, 5, 6, 8, 9). | Not 7 new builds — the per-scenario UX response (no journey provided) + an `edge_scenario` tag (from the Gap 4 realism scorer) + thresholds pending the career-trajectories doc. | Underspecified · UX + thresholds |
| **14. Salary trajectory curve** | Partial · mostly grounded assembly | `salary_range` per role profile (Tier 1/2) + grounded salary facts (`salary_facts.py`, live, confidence + sources). Target salary on path cards. **Every role level already has a salary band.** | Assemble grounded per-level/node bands along the trajectory timeline — a step progression, **no salary interpolation**. Dip is *emergent* (a bridge/leg node band lower than current), not modeled. Residual heuristic: rare orphan-dip (pay cut with no role change) → low-confidence; chart smoothing = frontend. ~Sprint 2. | Partial · grounded assembly |
| **15. Pivot handling** | Partial · surface + persist | `user_skills` accumulates; readiness recomputes against new target; goal change live via `trajectory_refinement.py`. The recompute already happens — silently. | Carry-forward summary (met/gap + start stage) = thin reuse of the existing recompute, **same computation as Gap 4 stacking re-credit** (~2d AI). History preservation = backend snapshot before change. Carry-forward UX = frontend. Trigger: explicit live; monthly-pulse trigger via Gap 12. | Partial · presentation + history |

> **¹ "Underspecified" status — note on requirement provenance**
> Several items the client marks "Not addressed" were never provided as a **user journey** in the first place. The platform was built against the user journeys that were available; where no journey defined the behaviour, the feature could not be built to an unstated spec. This is not the same as missing a known requirement. For these items we (a) acknowledge the capability is functionally needed, and (b) propose an immediate fix. The "Underspecified · needed · fix proposed" status is used in place of "Not addressed" wherever the gap stems from a requirement/journey that was not specified, rather than one we overlooked.

> **² "Built Today" — shipped code vs design-stage (read with care)**
> The "Built Today" column and the per-gap "Built today" notes mix two things: capabilities **shipped in `apps/AI`** and capabilities that are **designed but not yet implemented.** Grounded against `ai-capabilities-inventory.md` (2026-06-23):
> - **Shipped (code):** hybrid retrieval, movement classification, retrieval gate + catalog fallback, grounded salary facts, web search (`app/search/`), "This Week" curation, resume parser, trajectory refinement, the path cards / `MAX_PATH_CARDS`, and the **BARS internal scoring APIs** (`app/baseline/*`, `/internal/baseline/*`).
> - **Designed, not yet built (verified):** the `trajectory_activities` / milestone-outcome model, `session_feedback` + bidirectional reputation, and Lifter matching are **design-stage** (their docs are marked "Design / greenfield"; the reputation/feedback/matching tables are not in code). Statements that reference these describe the *designed* model, not shipped code.
> - **Confirm with the AI engineer (build status not verified here):** the questionnaire *flow/UX* beyond the scoring APIs, and the `user_skills` + readiness-recompute loop.
>
> Where a gap's response leans on a design-stage item, it is building on a model we are committed to building anyway — not asserting it already runs.

> **Expected outcome (client)**
> A revised technical approach that addresses each gap area listed above with a concrete implementation plan, data model changes where applicable, and effort estimates. The Platform Requirements Blueprint serves as the requirements specification.

---

## Cross-cutting architecture — most gaps are a few shared patterns

Read individually, the 15 gaps look like 15 features. They are not: the responses reuse a small number of mechanisms, which is why the incremental cost is far below the surface area. Five patterns carry most of the work.

**1. KB-first, grounded web-search fallback that persists.** Serve from the knowledge base; on a miss, ground via web search and **persist the result back** so the KB auto-grows — never a live search on every request, and no separate "refresh" cycle. *Powers:* trajectory retrieval/composition (1, 6), KB growth (3), learning resources (10), salary facts/curve (14).

**2. One trust classifier (guardrail + provenance + match) → one confidence label.** The reflection/guardrail pass, the source provenance, and the grounded-match score combine into a single tiered outcome that decides serve-vs-fail-closed **and** sets the Curated / Data-Grounded / AI-Assisted label. *Powers:* guardrails (2), confidence transparency (7), bridge validation (6), salary-curve confidence (14).

**3. One "credit accumulated skills against a (new) target" computation.** The readiness recompute that already runs is the same met/gap + start-stage summary behind roadmap stacking (4), pivot carry-forward (15), and milestone re-credit. *Powers:* reality calibration (4), pivot handling (15).

**4. One activity model.** The per-user `trajectory_activities` model (skill-tagged, status-tracked) absorbs Lifter recommendations (11) and learning resources (10) as added/linked activities — no separate stores. *Powers:* expert→roadmap (11), resources (10).

**5. Detection exists; the gap is the UX journey or functional spec.** For several gaps the system already *detects* the condition — what is unspecified is the response. Two honest sub-types: **underspecified UX journey** (no journey was provided) — reality calibration (4), edge cases (13); and **functional design pending** (mechanism/data exist, the *what/when* is not detailed) — progressive profiling (9), Pulse engagement (12).

The practical implication: most "gaps" resolve into building these few patterns well, plus a short list of genuine change requests — full AI-impact layer (8), validated bridge graph (6), curated resource ops (10), the Lifter flywheel + automated transcription (11), and KB editorial tooling (3).

---

## Gap Areas

Each gap below states what the Blueprint requires, what the current technical approach covers (or does not cover), and a concrete example that illustrates why the gap matters. Internal assessment is shown at the bottom of each card, split into what is built today and what remains as incremental work.

### Gap 1 — Trajectory Retrieval Mechanism

*How the system finds the right trajectory for a given user profile and aspiration*

**Blueprint requirement**

The platform must retrieve 2-3 relevant trajectory options given a user's current role, skill profile, and aspiration. This requires a multi-step retrieval mechanism that handles two fundamentally different patterns: vertical growth within a domain (SWE to Senior SWE) and domain switches (Finance to Product Management). For domain switches, the user's profile is semantically close to their current domain, not their target, which means a single embedding search will fail. The Blueprint specifies a 4-step retrieval hierarchy: direct KB match, KB composition from known data points, partial KB + LLM, and full LLM generation.

**Current technical approach coverage**

The Overview tab states: "3 · Trajectory → Roadmap → Catalog path personalized by readiness gaps." This is the only reference to trajectory retrieval in the document. There is no specification of how the system looks up a trajectory, how it handles domain switches differently from vertical growth, or what happens when no catalog entry matches the user's query.

> **Example: Domain switch scenario**
> A Chartered Accountant with 5 years of experience in audit wants to move into Product Management at a technology company. The user's skill profile (financial analysis, audit compliance, GAAP standards) has minimal semantic overlap with the target role (product strategy, user research, roadmap prioritization). A straightforward search against the trajectory catalog by the user's current skills will not surface PM trajectories. The retrieval mechanism needs to resolve both endpoints independently — identify the user's current position AND the target position — and then find or compose a trajectory connecting them. The technical approach does not address how this works.

**Internal Assessment**

> **Built today — documentation gap only**
> Full multi-layer retrieval pipeline is live in `apps/AI`: lexical (Postgres FTS + ILIKE + pg_trgm + rapidfuzz rerank, `trajectory_retrieval.py`) → dense ANN (pgvector HNSW cosine, `embedding_retrieval.py`) → hybrid fusion (Reciprocal Rank Fusion k=60, `hybrid_retrieve.py`) → movement classification (vertical / horizontal / IC→mgmt, `movement_classify.py`) → profile fit scoring (`bff_trajectory_catalog.py`) → retrieval gate (rank < 40 or profile fit < 60 triggers fallback, `bff_retrieval_gate.py`) → LLM on-demand generation (`trajectory_catalog_fallback.py`). When two role profiles are known but no direct trajectory connects them, both profiles are passed to the LLM fallback for composition — covering step 2 of the Blueprint's 4-step hierarchy. All 4 retrieval steps are addressed. This is not described in the v2 document because v2 scopes to the intelligence layer, not the retrieval infrastructure.

### Gap 2 — LLM Fallback Strategy with Guardrails

*What happens when the Knowledge Base does not contain a matching trajectory*

**Blueprint requirement**

The KB will not cover every career combination at launch. The platform needs a defined fallback strategy: when no KB match exists, the system uses LLM generation with strict guardrails. These guardrails must include schema validation (output matches the trajectory data structure), timeline sanity checks (a 2-level career jump cannot be estimated at 2 months), salary range validation against known market data, skill taxonomy alignment (generated skills must use canonical skill_keys from the taxonomy), and hallucination checks (recommended bridge roles must be real, hireable positions). If guardrail validation fails and cannot be auto-corrected, the platform must show an honest "we do not have reliable data for this combination" message rather than presenting unvalidated output.

**Current technical approach coverage**

The document mentions "Grounded LLM, structured I/O" as a cross-cutting principle, applied to questionnaire anchor generation and milestone derivation. However, there is no mention of LLM usage for trajectory generation, no fallback strategy when the KB lacks a match, and no guardrail specification for validating LLM-generated career paths.

> **Example: Unvalidated LLM output risk**
> A user in Mechanical Engineering wants to transition to AI/ML Engineering. If the KB does not have this specific transition, the system falls back to LLM generation. Without guardrails, the LLM might generate a trajectory suggesting "AI Ethics Consultant" as a bridge role (a position that barely exists in the Indian job market at the junior level), estimate a 6-month timeline for a transition that realistically takes 2-3 years, or reference skill names that do not exist in the taxonomy ("prompt engineering mastery" instead of a canonical skill_key). Each of these would undermine user trust in the platform.

**Internal Assessment**

> **Built today — two-agent architecture implemented**
> The two-agent approach (generation agent + reflection/verification agent) has been implemented. The reflection agent validates the generation agent's output before it is returned. This addresses the core guardrail requirement: schema validation, taxonomy alignment, and hallucination checking are enforced by the reflection pass. Further testing is needed to validate edge case coverage, particularly for extreme career jumps and low-data combinations. See `docs/improvements.md` § "One-shot to two-agent" and `docs/skill-trajectory-gaps.md`.

> **Proposed resolution — tiered confidence (one classifier resolves the fail-closed decision, delivers Gap 7's label, and defines the honest-failure UX)**
> The AI-decisions table asks: *fail closed on guardrail failure, or best-effort with an `ai_assisted` label?* It is not binary. A single classifier over three signals we already have produces both the serve/fail decision **and** the confidence label:
> 1. **Guardrail outcome** (Gap 2 validator) — hard fail / soft pass / clean pass.
> 2. **Provenance** — catalog hit vs LLM fallback (existing `trajectory_bff_llm_fallback` flag) + the Gap 3 `status` (`curated` / `reviewed` / `ai_generated`).
> 3. **Grounded match confidence** — *when we serve from grounded data*, how well it actually matches: the retrieval match score (RRF rank + profile fit, Gap 1) and the grounding confidence on facts (grounded salary `confidence` + source URLs, Gap 14). A weak catalog/grounded match must not wear the same badge as a strong one.
>
> | Outcome | Decision | Gap 7 label |
> |---|---|---|
> | Hard guardrail fail (after one auto-retry) | **Fail closed** — "we don't have reliable data for this combination" | (no card shown) |
> | Clean pass · catalog hit · high match · status `curated`/`reviewed` | Serve | **Curated** (default, no badge) |
> | Clean pass · grounded composition (both profiles / grounded facts) · good match | Serve | **Data-Grounded** ("Built from our career data") |
> | Soft pass · thin grounding / low match / pure LLM fallback | Serve | **AI-Assisted** ("estimates are approximate") |
>
> So Gap 2 and Gap 7 are the **same decision surface**: the guardrail-plus-match outcome *is* what sets the tier. The honest-failure UX is just the top row — a failure signal from the reflection agent propagated BFF → worker → frontend with a dedicated UI state; the other rows carry the confidence badge. The same validator also gates **bridge compositions** (Gap 6's "real hireable role" check) — one validator, three payoffs (serve/fail, label, bridge gate).

> **⚑ Internal flag — guardrail validator coverage needs verification**
> The two-agent architecture exists, but the formal guardrail validator logic — schema check, timeline sanity (level-jump vs month estimate), salary bounds against grounded facts, canonical `skill_key` verification, one auto-retry then fail-closed — has not been explicitly confirmed as covering all Blueprint guardrail cases. The AI proposal scopes 3 days (Sprint 1) to build this validator in `trajectory_generation.py`. Confirm with AI engineer whether the reflection agent's current checks already cover these cases or if the validator is net-new code before Sprint 1 is approved. See AI Proposal tab → Gap 2 proposal.

### Gap 3 — KB Growth and Promotion Pipeline

*How LLM-generated trajectories get validated and promoted into the Knowledge Base over time*

**Blueprint requirement**

Every LLM-generated trajectory must be logged to a candidate table with full metadata (generation timestamp, guardrail results, user selection data). A demand signal mechanism must track which LLM-generated combinations are requested most frequently and which have the highest user selection rates. On a 15-30 day cycle, the team reviews the highest-demand candidates, validates them against market data, and promotes verified trajectories into the KB. Once promoted, the same query triggers a direct KB hit instead of LLM generation. The target is 60% KB hit rate at launch, improving to 85%+ by month 6.

**Current technical approach coverage**

Not addressed. The document describes the trajectory catalog as a static data source. There is no candidate logging mechanism, no demand tracking, no review workflow, and no promotion process. The compute-once caching strategy described in the document applies to BARS anchors and milestone derivations, not to trajectory generation.

> **Example: Cost and quality impact**
> If 40% of user queries require LLM generation at launch and this percentage does not decrease over time, the platform incurs ongoing compute costs for the same career combinations that users repeatedly request. If the SWE-to-Data-Scientist transition is requested 500 times in the first month via LLM, that is 500 LLM calls for the same output. With a promotion pipeline, the first LLM generation gets logged, reviewed, validated, and promoted. The next 499 users get a KB hit at near-zero marginal cost with higher confidence data.

**Internal Assessment**

> **Built today — self-growing loop is already closed**
> `trajectory_catalog_fallback.py` writes a new v2.0 JSON catalog row to the `career_trajectories` table every time the retrieval gate misses, with embeddings backfilled via `backfill_trajectory_embeddings.py`. The generation → persist → serve loop is closed: the first user triggers an LLM fallback, and every subsequent user requesting the same combination gets a direct catalog hit at near-zero marginal cost. KB growth is automatic and self-improving today.

> **Why we are *not* gating visibility on promotion**
> The Blueprint's literal framing — candidate → human review → *promote* → *then* serve from KB — is incompatible with a real-time fallback. If promotion were a precondition for showing a trajectory, the first user to hit any novel combination would get nothing (or wait for a human reviewer), which defeats the purpose of having an LLM fallback at all. The correct model decouples the two: **visibility is immediate** (serve on next request, as built today), and **promotion is an asynchronous confidence *upgrade*, not a gate.** A trajectory is live the whole time; review only changes its *trust level*, never its existence.

> **Built incrementally (AI/backend) — small: a status column + a demand summary**
> Two low-cost additions close the technical side of this gap:
> 1. **`status` / `source_confidence` column** on the trajectory row (`ai_generated` → `reviewed` → `curated`). This is needed because once an auto-generated row lands in the catalog, the *next* request is a **catalog hit, not an LLM fallback** — so without an explicit marker, an un-reviewed AI row silently starts looking identical to a curated one (and Gap 7's confidence label would wrongly render "Curated"). The column does double duty: it keeps Gap 7's provenance honest after a row becomes a catalog hit, and it acts as the worklist for the management view below.
> 2. **Demand summary** — telemetry is already emitted on each generation (combo fingerprint, selection outcome); all that's needed is an aggregate **summary on top of the candidate rows** (top-N requested combinations, selection rates). This is a view/query (~1 day, the "Gap 3-lite" telemetry item), not new infrastructure.
>
> There is no need for a candidate-vs-live table split, a promotion pipeline, or a generation-time review gate. The loop already self-grows; these two items just make it *observable* and *provenance-honest*.

> **Legitimate gap — but it sits on the client/product side, not AI**
> What is genuinely undefined is the **UX and product surface**, and this is the real Gap 3:
> - **How should AI-generated trajectories be shown** to the user vs. curated ones (ties directly to Gap 7's confidence labels)?
> - **A very simple KB management view** whose only job is to let a human (or human/agent hybrid) *promote* an `ai_generated` row to `reviewed`/`curated`. This does not need to be a full editorial workflow — and critically, the **same view also handles staleness**: curated trajectories go out of date over time and need re-review regardless of AI. So this is unified KB lifecycle tooling, justified independently of LLM growth, and reasonably **deferred to post-launch ops**.
> - **Where the demand summary surfaces** (admin screen / internal dashboard).
>
> In short: the *generation and serving loop is closed and self-improving today*; the incremental AI/backend work is just a `status` column plus a demand summary; and the remaining gap is a product/UX decision on provenance display + a lightweight promote-and-staleness management view, which is shared ops tooling rather than a net-new pipeline.

### Gap 4 — Reality Calibration for Unrealistic Aspirations

*How the platform handles users whose goals exceed what is achievable in their stated timeline*

**Blueprint requirement**

The platform must detect unrealistic aspirations using career level distance computation and domain switch complexity scoring. When the gap between the user's current position and their target is too large for their stated timeline, the platform must: (a) acknowledge the long-term ambition, (b) show the full realistic journey with all intermediate steps and timelines, (c) present 2-3 achievable trajectory options for their actual timeline, and (d) connect the near-term options to the long-term vision. This applies to both unrealistic timelines within a domain and unrealistic domain switches.

**Current technical approach coverage**

Not addressed. The end-to-end flow assumes: baseline assessment, readiness computation, trajectory retrieval, roadmap generation. There is no mechanism for detecting that the user's aspiration is unrealistic, no level distance computation, and no reframing workflow.

> **Example: Unrealistic timeline**
> A Junior Analyst with 1.5 years of experience states they want to become CFO within 12 months. The career level distance is approximately 6 levels (Junior Analyst to Senior Analyst to Finance Manager to Senior Finance Manager to Director of Finance to VP Finance to CFO), with a realistic cumulative timeline of 15-20 years. If the platform generates a trajectory toward CFO with a 12-month timeline, it produces a plan that is not achievable and damages credibility. The platform needs to show the user the full CFO path, then present Senior Analyst as the achievable next step within their timeline, positioned as Step 1 on the CFO journey.

> **Example: Unrealistic domain switch**
> A Finance professional with 3 years of experience wants to become a Solution Architect within 1 year. Solution Architecture requires deep engineering foundations that cannot be acquired in 12 months from a non-technical starting point. The platform needs to detect this, surface the realistic timeline (5-7 years with a bridge path through technical roles), and offer achievable alternatives that move the user toward the long-term goal: Technical Business Analyst, Pre-sales Consultant, or Finance Systems Analyst as first steps.

**Internal Assessment**

> **Built today — grounding signals for detection exist**
> Role taxonomy ordinal levels make career level distance computable, and `movement_classify.py` differentiates vertical vs horizontal transitions and scores domain switch complexity. The retrieval gate and LLM fallback handle cases where no direct trajectory exists, and the QA matrix covers extreme jumps (SDE-1 → CFO must return a credible long-horizon bridge or flag low confidence; SDE-1 → CTO in 1 year must be capped). These are the signals we can *ground* a realism judgment on — not a finished realism mechanism.

> **Underspecified — both the realism mechanism AND the UX journey**
> Two things are unspecified here, not one:
> 1. **The realism detection mechanism itself.** There is no agreed definition of what is "realistic" — how many levels in how many years, how much domain distance is too far. We cannot invent these thresholds. The only defensible mechanism we can build today is to **ground the judgment in the trajectory data we already have** (and similar trajectories surfaced via fallback): if comparable real transitions exist at that pace, the goal is plausible; if none do, we flag low confidence. **Any guardrail beyond that grounding — hard caps, level-per-year limits — must be specified by the client** (and depends on the career-trajectories doc; shared with Gap 13).
> 2. **The UX response journey.** No user journey was provided for what the user sees when a goal is flagged. The 4-part reframe (acknowledge ambition → show full realistic journey → present achievable near-term options → connect to long-term vision) is undefined. This is taken up here, not deferred elsewhere.

> **Incremental (what we propose to build) — long-term roadmap + roadmap stacking**
> Rather than projecting a precise far-future plan — which AI estimates poorly and which changing conditions invalidate anyway — we propose **roadmap stacking**: ground and generate the **near-term roadmap** against the data we have now, and when the user completes it, generate the **next segment aligned to their long-term target**. Each segment is grounded at the point it becomes relevant, so reliability improves as the user advances rather than degrading over a long horizon. This is the honest answer to the Blueprint's "show the full realistic journey": a grounded near-term plan that demonstrably *stacks* toward the long-term goal, instead of a speculative multi-year projection presented as fact. This roadmap-stacking mechanism is the concrete incremental deliverable for Gap 4 (and links to Gap 15 pivot/carry-forward, since each new segment recredits accumulated skills).

### Gap 5 — Multiple Trajectory Options with Tradeoff Comparison

*Users must see 2-3 options with clear tradeoffs, not a single prescribed path*

**Blueprint requirement**

For each user query, the platform must generate 2-3 trajectory options presented in a comparison view. Each option must show: timeline, salary trajectory (current to any transition dip to target, differentiated by Tier 1 / Tier 2 city), total skill investment required, difficulty rating, AI impact on the target role, and a summary of what the user gains versus what they give up. Users make an informed choice between options rather than receiving a single recommendation.

**Current technical approach coverage**

The flow describes "catalog path personalized by readiness gaps" in singular form. There is no specification for generating multiple options, no comparison view, and no tradeoff presentation. The readiness computation computes gaps against a single target role.

> **Example: Why multiple options matter**
> A Senior SWE wanting to grow could pursue: (A) Staff Engineer at current company — lower risk, 12-18 months, requires deep system design, modest salary increase; (B) Staff Engineer at a product company — medium risk, 18-24 months including a job switch, requires both system design and cross-team leadership, larger salary jump; (C) Engineering Manager — different track entirely, requires people management skills, potentially faster timeline, different long-term trajectory. Presenting only Option A deprives the user of choices that might be better aligned with their constraints and preferences.

**Internal Assessment**

> **Built today — not a gap**
> Multi-option path cards are a core product feature and are live. `MAX_PATH_CARDS = 4` in `bff_trajectory_catalog.py`. The capability matrix confirms: "Career path options: 2–4 cards: match %, salary, ROI, effort, timeline — Live." See `specs/003-home-rise` (Top 4 path cards with trajectory selection). The Revised Technical Approach v2 focuses on the intelligence behind each path, not the selection UI — its singular phrasing is a documentation choice, not a design constraint.

> **Remaining incremental — structured tradeoff comparison UI**
> The core multiple-options feature is built. The incremental item is the structured per-option tradeoff view: explicit difficulty rating, per-option AI disruption impact, and a "what you gain vs. what you give up" summary. This is a UI design and data composition item, not a backend capability gap.

### Gap 6 — Bridge Role Paths for Domain Switches

*Intermediate career steps when a direct switch is not feasible*

**Blueprint requirement**

Many domain switches cannot happen as direct jumps because the hiring market does not support them. The platform must identify when a direct transition is not realistic and recommend bridge roles — intermediate positions that leverage the user's existing skills while building toward the target domain. Bridge paths should show the full sequence of roles, the timeline for each step, and how each step builds transferable skills for the eventual target.

**Current technical approach coverage**

Not addressed. The document does not reference bridge roles, intermediate career steps, or multi-step transitions. The trajectory model appears to assume direct source-to-target paths.

> **Example: CA to Product Manager**
> No company hires a Chartered Accountant directly into a Product Manager role. The market requires product experience. Two bridge paths exist: (1) CA to Finance Business Analyst at a technology company (6-12 months, leverages financial analysis skills) to APM at a fintech company (12-18 months, internal or external move). (2) CA to Finance Business Partner at a product company (6-12 months) to internal transfer into a product role. Without bridge role recommendations, the platform either tells the user the transition is impossible (unhelpful) or generates a direct CA-to-PM trajectory (unrealistic).

**Internal Assessment**

> **Built today — domain switch detection**
> `movement_classify.py` detects horizontal transitions and domain switches and the retrieval pipeline handles these differently from vertical growth. Note the current limitation: classification resolves a move as *either* horizontal *or* vertical, so a bridge — which is a *mixed sequence* (a horizontal hop, then vertical growth toward the target) — is not produced by classification alone.

> **Simple fix (incremental) — grounded bridge composition via the existing fallback**
> The same mechanism behind Gap 1 unlocks most of this cheaply. When the retrieval gate triggers on a large domain switch, we already retrieve *similar / neighbouring* trajectories (partial source-domain and target-domain transitions) even when no direct match exists. Passing those top-K neighbours into the fallback LLM as **grounding exemplars** — alongside the source and target role profiles — lets it compose a **bridge sequence** (1–2 intermediate roles, per-leg timeline, transferable-skill rationale) anchored in real retrieved roles rather than invented ones. The Gap 2 reflection/verification pass then validates the proposed bridge roles against the taxonomy / retrieved set, which directly satisfies the Blueprint's "bridge role must be a real, hireable position" guardrail. The only routing addition is a "needs-bridge" signal from `movement_classify.py` when domain distance is large, to select the bridge-grounded prompt. This is a small extension of the existing fallback, not a new subsystem.

> **Limitations of the simple fix — state honestly**
> Bridge quality is bounded by catalog coverage: if no similar transitions exist yet, the composed bridge is weaker (mitigated over time by KB auto-growth, Gap 3). Output is LLM-composed, so it carries a `data_grounded` / `ai_assisted` confidence label (Gap 7), never `curated`. It is grounded multi-hop *composition*, not an authoritative market-validated path.

> **Deferred → CR — full validated bridge graph**
> A market-validated, multi-hop bridge **graph** with curated role nodes/edges and an up-front multi-leg planner (authoritative CA → Finance BA → APM sequences shown as a single validated artifact) remains a separate build, dependent on curated trajectory data. Raise as a CR only if the client wants authoritative bridges beyond grounded LLM composition. See `docs/proposal-gap-analysis.md` (deferred: "bridge paths" and "4-step domain-switch retrieval").

> **One workstream, not five — Gaps 1, 2, 3, 6, 7 (and 4's grounding) are the same loop**
> These gaps all sit on a single mechanism: **retrieve → fallback LLM compose → reflection/guardrail validate → confidence label → persist + telemetry.** They are best addressed *in one go*, not as separate line items:
> - **Gap 1** — retrieval + endpoint composition (live)
> - **Gap 6** — feed retrieved neighbours into the *same* fallback to compose grounded bridges
> - **Gap 2** — the reflection/guardrail pass that validates both direct and bridge compositions (incl. "real hireable role" check)
> - **Gap 7** — the confidence/provenance label that the guardrail + retrieval-source naturally produce
> - **Gap 3** — the `status` column + generation telemetry that the same persist step writes
> - **Gap 4** — reuses this loop's grounded retrieval to pick realistic near-term targets for roadmap stacking
>
> Building them together means one prompt/validator/label contract instead of five, and it maps directly onto **AI Sprint 1 (Gaps 2, 7, 3-lite)** plus the small bridge extension (Gap 6). One integrated trust-and-composition layer.

### Gap 7 — Confidence Transparency on Trajectory Outputs

*Users must know how much to trust the data behind each trajectory*

**Blueprint requirement**

Every trajectory shown to a user must carry a confidence label: Curated (expert-reviewed, salary-validated, full data coverage — no special label needed, this is the default trusted experience), Data-Grounded (both role profiles exist, trajectory composed from known data points — labeled "Built from our career data"), or AI-Assisted (partial or no structured data, LLM-generated — labeled "AI-assisted recommendation, estimates are approximate"). LLM-generated trajectories can never be labeled Curated regardless of output quality.

**Current technical approach coverage**

Not addressed. The document does not reference confidence levels, data provenance labels, or any mechanism for communicating to users how a trajectory was generated.

**Internal Assessment**

> **Built today — source provenance flag exists**
> The path card response already includes `trajectory_bff_llm_fallback: true/false`, which distinguishes catalog-retrieved paths from LLM-generated ones. This is the exact hook needed — we know at the API response level whether a trajectory came from the catalog or was generated on-demand.

> **Remaining gap (incremental) — label taxonomy + UI surface, produced by the Gap 2 classifier**
> What is missing is the three-tier label itself (Curated / Data-Grounded / AI-Assisted) and its UI surface. Crucially, this is **not a separate mechanism** — it is the output of the **tiered-confidence classifier defined in Gap 2**, which already combines the three signals this label needs: guardrail outcome, provenance (`trajectory_bff_llm_fallback` + Gap 3 `status`), and grounded match confidence (retrieval score + grounded-fact confidence). LLM-generated paths can never reach `curated` because provenance gates that tier. Implementation is therefore low-effort: surface the classifier's `source_confidence` enum on the path card response schema and render the badge. See Gap 2 → "tiered confidence" for the full decision table.

### Gap 8 — AI Impact as a Cross-Cutting Feature

*AI disruption data must be embedded throughout trajectories, roadmaps, and skill assessments*

**Blueprint requirement**

The Blueprint defines AI impact as a feature that appears across every layer of the platform: trajectory options must show AI disruption level, skills gaining and losing value, and relevant AI tools for the target role. Roadmap activities must embed AI tool learning and AI-augmented workflows within milestone activities. Skill assessments (BARS) must include AI-augmented behavioral anchors at advanced levels. The platform must proactively warn users when their current role or target role has high AI disruption risk. Per-role AI impact data must be maintained and refreshed quarterly.

**Current technical approach coverage**

The role profile table includes a single field: `ai_automation_risk: text`. This is one data point on one entity. There is no specification for AI impact at the trajectory level, no AI-augmented BARS anchors, no AI tool learning in roadmap activities, and no proactive warning mechanism for users in declining fields.

> **Example: Insufficient vs required coverage**
> For a Data Analyst targeting a Senior Data Analyst role, the current approach would show `ai_automation_risk: "medium"` on the role profile. The Blueprint requires significantly more: the trajectory option should state "Data analysis is being augmented by AI tools. This trajectory accounts for this: milestones include AI analytics tool proficiency, and emphasis shifts toward insight communication and business strategy." Roadmap activities should include "Evaluate 3 AI analytics tools relevant to your domain." BARS assessment at the advanced level for Python in the Data Science track should reference AI-augmented workflows.

**Internal Assessment**

> **Built today — single field exists**
> `ai_automation_risk: text` on role profiles is the agreed v1 scope. See `docs/data-model-role-profiles-and-proficiency.md` and the Skills & Trajectories tab of the Revised Technical Approach. Unlike the retrieval cluster, this gap is *not* underspecified — the Blueprint is precise about what it wants; it is well-specified but largely outside the current SOW.

> **Immediate wins (offered, in-scope) — surface what we already have, and let BARS use it**
> Three low-cost items make AI impact visible without the full build, all reusing the existing `ai_automation_risk` field:
> 1. **Surface the target role's risk on the path card** (a display of existing data).
> 2. **Proactive warning when the current or target role is high-risk** (a threshold on the same field).
> 3. **Feed current + target role risk into the existing BARS generation** and let it prioritise — emphasise AI-augmented behaviours in advanced-level anchors and weight which skills to assess where risk is high. BARS generation is already LLM-based and grounded, so this is a prompt + plumbing change (~1–2 days), not a new intelligence layer.
>
> **Honest limitation on (3):** this is *role-level-risk-informed*, not true *per-skill* AI intelligence — the LLM infers skill implications from a role-level signal. It satisfies the spirit of the Blueprint ask (advanced anchors reflect AI augmentation; high-risk roles get emphasis) but is an approximation, not authoritative per-skill value data. The authoritative per-skill version remains part of the CR below.

> **Genuine change request — the rest of the cross-cutting layer**
> The remaining Blueprint asks — activity-level **AI-tool recommendations** embedded in roadmap activities (links to Gap 10 content ops), a **skills-gaining/losing-value** signal per role/skill, **trajectory-level disruption** signals beyond a single field, and a **quarterly data refresh** — touch every layer of the platform simultaneously and constitute a material scope expansion. This is a genuine change request, not a documentation or sequencing gap. Note: our web search capability (`app/search/`) makes the *data sourcing* for AI-tool and skill-value signals more feasible than before, but the build and the ongoing refresh remain net-new.

### Gap 9 — Progressive Profiling Across Journey Phases

*Specific information must be collected at specific journey phases, not all at onboarding*

**Blueprint requirement**

The Blueprint defines a progressive profiling model with six capture points: onboarding (3-4 min: identity, aspiration, timeline), pre-trajectory display (2-3 min: BARS assessment on relevant skills), post-trajectory-selection (1-2 min: weekly hours, salary dip tolerance, learning budget, learning preferences), monthly pulse (1-2 min: goal validation, motivation, blockers), milestone completion (2-3 min: skill re-assessment), and post-Lifter session (1-2 min: session recommendations capture). Each input is captured at the phase where it becomes relevant, not before.

**Current technical approach coverage**

The Baseline Questionnaire tab provides a thorough design for skill proficiency assessment via BARS. However, the broader profiling question is not addressed: where are aspirations captured? Where are constraints (weekly hours, salary dip tolerance, learning budget) captured? Where is the monthly pulse check-in? The document focuses on skill assessment but does not specify the full information capture across the user journey.

> **Example: Why timing matters**
> Asking a user "How many hours per week can you commit to career development?" at onboarding is premature — they have not yet seen what their trajectory looks like. Asking it after they have selected a trajectory (and have context on what the journey requires) produces more accurate answers and directly feeds into roadmap pacing. Similarly, asking "What is your salary dip tolerance?" before the user sees that their chosen transition involves a salary dip is meaningless. Each data point must be captured at the moment it becomes actionable.

**Internal Assessment**

> **Built today — fields exist (intent + constraints + skill proficiency)**
> The questionnaire design captures intent (T2: target, switch openness) and execution constraints (T3: hours/week, budget, constraints) alongside BARS skill proficiency; resume parsing pre-fills profile fields from an uploaded CV (`resume-parser.service.ts` — Live). See `docs/adaptive-baseline-questionnaire.md`. The data model for these inputs is not the gap.

> **Reframe — the 6 capture phases mostly map to other gaps; only phase 3 is net-new sequencing**
>
> | Blueprint phase | Status |
> |---|---|
> | 1. Onboarding (identity, aspiration, timeline) | Questionnaire T1/T2 — exists |
> | 2. Pre-trajectory (BARS) | Questionnaire — exists (the core of this gap) |
> | 3. Post-selection (hours, **salary-dip tolerance**, budget, preferences) | **The adjustment — see below** |
> | 4. Monthly pulse (goal / motivation / blockers) | Owned by Gap 12 (Pulse) — open: input vs output |
> | 5. Milestone completion (skill re-assessment) | Owned by the activities / readiness loop (Gap 4 / milestone assessment, deferred) |
> | 6. Post-Lifter session (recommendations) | Owned by Gap 11 |
>
> So progressive profiling is largely *orchestration* of capabilities that already exist or are covered by other gaps — not a new subsystem.

> **The adjustment — functional requirements to be detailed (what + when), plus one new screen**
> The data model exists; what is not detailed is the **functional requirement: which inputs are captured at which of the 6 phases, and on what trigger.** This needs a functional-design pass (the same kind Gap 12 needs for Pulse), not a new subsystem. The one genuinely new *build* that falls out of it: **relocate / split the execution-constraint capture to a distinct screen *after* the user sees their trajectory options.** The Blueprint's point is timing — asking "what is your salary-dip tolerance?" before the user has seen that their transition involves a dip is meaningless; asking it post-selection makes the answer contextual and feeds roadmap pacing. Concretely: split T3 so hours/week + budget + (new) **salary-dip tolerance** are captured post-selection. The rest is detailing what/when across the phases the table maps above.

### Gap 10 — Learning Resource Layer

*Activities must link to specific learning materials, not just describe actions*

**Blueprint requirement**

Every activity in the roadmap must connect WHAT to do with HOW to do it. This means linked learning resources (courses, articles, videos, projects) per activity, filtered by: free vs paid (based on user's learning budget), time estimate (so users can plan against available hours), level appropriateness (entry-level users should not be directed to advanced resources), and India relevance. At launch, a minimum of 5-10 curated resources per skill for launch domains. Over time, Lifter recommendations during sessions grow the resource base organically.

**Current technical approach coverage**

The `trajectory_activities` table includes an `action: text` field (a concrete step description) and a `skill_key` reference. There is no resource linking, no resource entity, and no mechanism for associating learning materials with activities or skills.

> **Example: Activity without resources vs activity with resources**
> Current: Activity says "Read DDIA ch.1-6, summarize patterns for your domain." This is specific and good, but it is one prescribed resource. For users who prefer video learning, or cannot access that book, there is no alternative. Required: the activity links to 3-5 resources for the same skill at the same level — the book, a free online course covering the same material, a video series, a hands-on project. Users pick based on their preference and budget.

**Internal Assessment**

> **Built today — activity scaffold + trajectory-driven fetch** *(activity model is design-stage² — see note)*
> The designed `trajectory_activities.action: text` provides concrete step descriptions, and the approach already fetches everything it needs from the trajectory on demand. Adding resources is another field fetched through the same path — there is no missing fetch mechanism. See `docs/data-model-milestone-outcomes-activities.md` (Design — not yet built).

> **One mechanism, not two — KB-first with web-search fallback that persists**
> The "web-grounded" and "curated content" options are *the same mechanism*, differing only in how the knowledge base gets populated. Resources attach to the skill/activity in the KB; at runtime we **fetch from the KB** (the data dependency), and on a miss we **fall back to web search and persist the result back into the KB** — so it auto-grows (same pattern as Gap 3) rather than running a live web search on every request or relying on a separate "refresh" cycle. Runtime behaviour is identical regardless of source.
> - **Option A — web-search-grounded population** (`app/search/`): cheap, broad, fresh; quality bounded; needs a URL-validity / reflection check so dead or hallucinated links are not surfaced.
> - **Option B — curated content population**: trusted, India-relevant, quality-guaranteed; a content-operations commitment.
> - Both write the same KB and can be combined (curated for launch domains, grounded fallback elsewhere).

> **The real gap — UX + data dependency, not a missing capability**
> Because the fetch mechanism already exists, this is neither an unstated requirement we overlooked nor a net-new subsystem. The remaining work is: (1) **UX** — how resources surface per activity (preference/budget filtering, display); and (2) **data dependency** — populating the KB. The incremental build (resource representation on the activity + KB fetch + web-search-fallback-persist) is small. The heavy part — *curated* quality at 5–10 resources per skill per domain plus the Lifter contribution workflow — is the content-operations commitment and remains a CR only if the client wants curated trust over grounded breadth.

### Gap 11 — Expert Session Input to Roadmap Integration

*Lifter recommendations must flow back into the Riser's roadmap as actionable items*

**Blueprint requirement**

After each Lifter session, the platform must capture structured outputs: 2-3 specific actionable recommendations (each tagged to a skill), resource suggestions, and any course corrections to the roadmap. These recommendations become suggested activities in the Riser's roadmap, marked "Recommended by [Lifter Name]." The Riser can accept or dismiss each suggestion. Over time, when multiple Lifters give the same recommendation for a specific transition, that recommendation becomes a default activity in the trajectory.

**Current technical approach coverage**

The `session_feedback` table captures: star_rating, would_request_again (boolean), and mentee_prepared (boolean). These are evaluation metrics, not content. There is no mechanism for capturing what the Lifter actually recommended, no skill-tagging of recommendations, and no workflow for inserting recommendations into the roadmap.

> **Example: Lost expert knowledge**
> A Lifter who is a Staff Engineer tells a Riser: "Skip the AWS certification for now, focus on system design fundamentals first. Read this blog post on distributed consensus, and try to own the next RFC at your company." In the current model, this session produces a 4-star rating and a "would request again: yes." The specific advice — skip AWS cert, read distributed consensus, own an RFC — is not captured anywhere. It exists only in the Riser's memory. The platform does not learn from it, and the roadmap does not adapt to reflect it.

**Internal Assessment**

> **Clarification — this is not the matching gap**
> Lifter *matching* (Riser skill gap → ranked expert) is a separate, already-covered mechanism (`docs/data-model-lifter-matching.md`, "Skill-based Lifter matching ✅" in the reference matrix). Gap 11 is the *post-session* direction: capturing what the Lifter recommended and feeding it into the roadmap. `session_feedback` stores only ratings (star_rating, would_request_again, mentee_prepared), so the advice itself is currently not captured. We should agree matching is done and treat Gap 11 as the distinct, small post-session flow below — not fold it into matching.

> **Approach — reuse the designed activity model; ask, don't infer**
> The milestone/activity model already designed for the roadmap does most of the work. `trajectory_activities` is a per-user table (`milestone_id`, `skill_key`, `action`, `status`, `activity_order`), the design **explicitly allows new activities to be added to a milestone during personalization**, and there is already a defined **activity skill-tagging derivation** (action text + the milestone's skill set as the candidate pool → one primary `skill_key`). See `docs/data-model-milestone-outcomes-activities.md` (design stage — not yet built, so this rides on a model we are building anyway, not a new subsystem). Gap 11 then becomes:
> 1. **Ask the Lifter to list 2–3 actions after the session** — explicit, not NLP-inferred from notes (more reliable, and avoids hallucinated recommendations).
> 2. **Translate each action into an activity** via the *existing* skill-tagging derivation, with an optional validation step (confirm the `skill_key`, optionally Lifter-confirmed).
> 3. **Insert against the current milestone** in `trajectory_activities` — the table already supports added activities.

> **Incremental additions (small)**
> Only three small things are net-new on top of the activity model: a `source` marker (`lifter` vs catalog/system) + `recommended_by` on `trajectory_activities`; an **accept/dismiss** state (a `suggested` / `dismissed` extension of the existing status vocabulary) plus its UX; and the post-session "list your recommendations" Lifter form. No new data subsystem, no separate recommendation store.

> **Deferred → CR — automated transcription + action inference, and the flywheel**
> Two further phases beyond the manual "list your recommendations" form:
> 1. **Automated session transcription + action inference** — capture the session audio/transcript and auto-infer the 2–3 skill-tagged actions (the LLM-extraction version of step 1), removing the manual listing step. This is the eventual automation of "ask, don't infer," and would still pass through the same skill-tag + validation pipeline.
> 2. **The flywheel** — repeated Lifter advice for the same transition becoming a *default* catalog activity (promoted from per-user to catalog), the same promote pattern as Gap 3 applied to Lifter-sourced activities.
>
> Both are deferred; the manual form is the launch path.

### Gap 12 — Engagement Cadence and Stall Detection

*Career development takes months to years. Without engagement design, users disengage.*

**Blueprint requirement**

The platform must implement a structured engagement rhythm: daily micro-actions (5-10 min, one task connected to the current milestone), weekly progress reviews (15-20 min, activities completed vs planned), monthly pulse check-ins (3-5 questions capturing goal changes, motivation, and blockers), and quarterly big-picture reassessments (progress vs plan, AI impact updates, trajectory revalidation). The platform must detect inactivity (stall detection) with graduated responses: 1 week (gentle nudge), 2 weeks (empathetic check-in), 4+ weeks (deeper outreach with option to pause). Event-driven triggers include milestone completion celebrations, post-Lifter session integration, and market shifts relevant to the target role.

**Current technical approach coverage**

The Milestones & Activities section mentions "weekly cadence" once in passing ("fixing retention: weekly cadence vs a 3-month block"). Activity status tracking exists (not_started / in_progress / done). There is no engagement model, no daily/weekly/monthly/quarterly rhythm specification, no stall detection mechanism, and no re-engagement workflow.

**Internal Assessment**

> **Built today — "This Week" curation is live**
> "This Week" deterministic curation is live: 3 ranked focus actions surfaced on the Rise dashboard, scored by milestone status, stage proximity, and pace context (`trajectory_focus_curation.py`). This is the daily/weekly micro-action layer, and it is real and shipped.

> **Reframe — Pulse: technical design done & planned; functional design + UX pending**
> The rest of the Blueprint's engagement model — cadenced insights (weekly / monthly / quarterly), event-driven triggers (milestone completion, post-session, market shifts), stall detection, and the monthly check-in — is essentially the job of the **Pulse service**. The honest split is across three layers:
> - **Technical design — done, planned to be implemented.** The Pulse *worker* as a service (event-driven worker, triggers, Cloud Pub/Sub, cron fallback, frequency guardrails) is designed at the architecture level and is on the implementation plan. This part is real — the engine has a home.
> - **Functional design — not yet detailed.** *What goes into* the worker — which insights, at what cadence, with what exact outputs — has not been designed. It came out of early brainstorming a couple of months ago, not a finished functional spec.
> - **UX — does not exist yet.** There is no Pulse UX designed.
>
> So this is not an overlooked implementation gap: the engine is planned, and the open work is **functional design (insight logic / cadence / outputs) + UX**, then build.

> **Functional design dependencies — call out, don't assume**
> Before Pulse's worker has content to run, the *functional* design must resolve (not yet decided):
> 1. **Insight taxonomy** — what kinds of insights Pulse produces.
> 2. **Cadence → insight mapping** — which insights fire at which cadence (weekly vs monthly vs quarterly) and on which events.
> 3. **Where the flow ends** — do insights *drive a user action flow*, or terminate at "insight surfaced" (informational)? This materially changes scope (and the UX).
> 4. **Monthly pulse — input or output** — is it a structured 3–5 question *capture* (feeding Gap 9 progressive profiling and Gap 15 pivot detection), or just a surfaced insight?
> 5. **Stall thresholds + responses** — the 1w / 2w / 4w+ bands and the platform response at each. (Stall detection itself is a deterministic rules + cron job over activity timestamps — same activity-driven style as "This Week" — once the bands/responses are defined.)
> 6. **Pulse UX** — the surface(s) where insights and the monthly check-in appear; not yet designed.
>
> Honest position to the client: "This Week" is live, the Pulse **worker is designed and planned**, and the remaining work is a **functional design + UX pass, then build** — not a set of overlooked features, and not a finished-and-ready engine either.

### Gap 13 — Edge Case Handling

*The platform must have defined responses for non-standard user scenarios*

**Blueprint requirement**

The Blueprint defines 7 specific edge case scenarios that require explicit handling: unrealistic timeline for aspiration level, unrealistic domain switches, reverse transitions (Manager back to IC), users in declining or AI-disrupted fields, conflicting goals (e.g., higher salary AND move to nonprofit), non-standard target roles (e.g., "climate tech product leader"), and users with skills but no formal credentials. Each scenario requires a defined detection mechanism and a constructive response that maintains user trust.

**Current technical approach coverage**

Not addressed. The end-to-end flow assumes a standard case: user has a role, has an aspiration, system retrieves a trajectory, user follows the roadmap. There is no specification for how the system behaves when the standard flow does not apply.

> **Example: Reverse transition**
> An Engineering Manager wants to return to an Individual Contributor role as Staff Engineer. This is an increasingly common pattern but has unique challenges: technical skills may have atrophied during management years, salary expectations may need adjustment, and in the Indian market there is a perception barrier around "stepping down." The readiness model must handle skill recovery (faster than acquiring from scratch), and the trajectory must address these specific concerns. The current technical approach has no mechanism for detecting or handling this scenario differently from a standard vertical growth case.

**Internal Assessment**

> **Built today — detection + test coverage exist**
> The QA report includes a 24-case trajectory path matrix covering extreme-jump and edge-case scenarios (SDE-1 → CFO, 1-year CTO, career returner, reverse transition, downshift, lateral, non-tech). Movement classification detects domain switches; the retrieval gate + LLM fallback + two-agent verification (Gap 2) handle retrieval misses and low-data combinations. The detection and fallback infrastructure already operates on these cases.

> **Reframe — the 7 edge cases are not 7 new builds; each maps to a mechanism we already have or are adding**
> Rather than treating edge cases as an unaddressed feature, map the Blueprint's seven scenarios onto existing / in-progress mechanisms:
>
> | Blueprint edge case | Handled by |
> |---|---|
> | Unrealistic timeline | Gap 4 realism grounding + roadmap stacking |
> | Unrealistic domain switch | Gap 4 + Gap 6 grounded bridge composition |
> | Reverse transition (Mgr → IC) | movement classification detects it; skill-based readiness handles recovery — needs UX framing |
> | Declining / AI-disrupted field | Gap 8 `ai_automation_risk` surface + proactive warning |
> | Conflicting goals (e.g. salary ↑ AND nonprofit) | Gap 9 constraint capture + Gap 5 multi-option trade-off view |
> | Non-standard target role ("climate tech product leader") | retrieval miss → Gap 1/2 grounded LLM composition + web-search grounding |
> | Skills but no formal credentials | readiness is already skill-based, not credential-based — needs UX framing |
>
> So the underlying response paths largely exist or are covered by other gaps. What is genuinely missing is the **edge-case tagging** and the **per-scenario UX** — not seven new engines.

> **Underspecified — UX response per scenario + thresholds (data dependency). Linked to Gap 4.**
> Two things remain, and like Gap 4 the first is *underspecified* (no user journey was provided for the seven edge cases), not overlooked:
> 1. **Per-scenario UX response** — what the user actually sees for each of the seven types. This is the joint design item shared with Gap 4. An `edge_scenario` tag (the seven Blueprint cases) is produced alongside the Gap 4 realism scorer, so detection feeds the UX once the journeys are defined.
> 2. **Threshold definitions** — what counts as "unrealistic" / "edge" depends on the career-trajectories doc (tracks + level ordinals). Thresholds stay product config pending that doc; defer the firm numbers until it lands.

### Gap 14 — Salary Trajectory Per Option

*Salary data must be composed into a trajectory-level projection, not just per-role snapshots*

**Blueprint requirement**

Each trajectory option must show a salary trajectory: current salary to any transition dip to target salary range, differentiated by Tier 1 / Tier 2 city, presented as a visual curve. This is one of the most important data points for users making career decisions, particularly for domain switches where a salary dip is common during the transition period.

**Current technical approach coverage**

The role profile includes `salary_range: jsonb` with Tier 1 / Tier 2 city differentiation. This is a good foundation, but it is per-role static data. There is no specification for composing role-level salary data into a trajectory-level projection that shows the full salary curve over the transition period.

> **Example: Salary curve for a domain switch**
> A SWE at a services company (current: 12-15 LPA) switching to a product company (target: 25-35 LPA after 2 years) may experience a dip to 10-12 LPA if they take an intermediate role to build product experience. The user needs to see: "Year 0: 14 LPA. Transition dip: 11 LPA (months 4-12). Recovery: 18 LPA (month 18). Target range: 25-35 LPA (month 24-36)." This cannot be derived from two isolated role salary ranges; it requires trajectory-level composition.

**Internal Assessment**

> **Built today — grounded salary foundation exists, and every level has a band**
> Two layers of salary data are live: (1) `salary_range: jsonb` per role profile (Tier 1/2, min/max/median in INR) — see `docs/data-model-role-profiles-and-proficiency.md`; (2) `app/grounding/salary_facts.py` — web-search-grounded salary tiers using `app/search/` (DuckDuckGo, live Jun 2026), providing grounded facts + source URLs + confidence score. Path cards already surface target-role salary. The important consequence: **every role level along a trajectory already carries a grounded salary band** — so the "curve" is mostly an *assembly* of facts we have, not a model we invent.

> **Reframe — it's grounded-band assembly, not a dip heuristic. Stitched vs single:**
>
> | Trajectory case | Curve | Grounding |
> |---|---|---|
> | **Stitched** (domain switch via bridge, or 2–3 stacked legs) | dip → recovery | each leg/bridge role is a real node with a grounded band; **the dip is just the bridge node's lower band** — emergent, not modeled |
> | **Single vertical** (e.g. SDE-2 → Staff) | monotonic step climb | each *level* on the climb has its own grounded band; step from band to band at each level transition |
> | **Orphan dip** (pay cut, no role/level change — rare) | heuristic dip | the only genuinely modeled case → labelled low-confidence |
>
> Because every node/level has a grounded band, there is **no salary interpolation between levels** — the band is held until the next role transition, then steps to that level's grounded band (a step progression; smoothing into a visual curve is cosmetic, frontend). The dip is *emergent* (a node band lower than the previous), so we never invent a dip number — except the rare orphan-dip, which we flag.

> **Remaining gap (incremental) — `salary_curve[]` assembly**
> What's left is the assembly layer: walk the trajectory's level/leg nodes, read each node's grounded Tier-1/Tier-2 band, place it on the stage timeline, and emit `salary_curve[]` on path enrichment — carrying a Gap 2/7 confidence tier per segment (grounded node = high; orphan-dip = `ai_assisted`). New `app/grounding/salary_curve.py`, ~Sprint 2; lighter than a "composer" because the per-node values are already grounded. **Drop the "year-by-year" framing** — it implies a precision we don't have; node/level-anchored steps are the honest granularity. Connects to Gap 6 (bridge node = dip), Gap 4 (stacked legs), and Gap 9 (salary-dip tolerance is captured *after* the user sees this curve). Chart visualisation is frontend, not AI.

### Gap 15 — Pivot Handling and Goal Changes

*What happens when a user changes their career target mid-journey*

**Blueprint requirement**

When a user changes their target role (detected via monthly pulse check-in or explicit action), the platform must: carry forward all skill progress (skills already acquired do not disappear), recompute readiness against the new target using the updated skill profile, generate new trajectory options that credit existing progress, and preserve the previous trajectory as visible history. The user should see that their prior work still has value in the context of their new direction.

**Current technical approach coverage**

Not addressed. The readiness model recomputes on skill changes (activity completion), but there is no specification for what happens when the TARGET changes rather than the user's skills. The `user_skills` table is designed for accumulation, not for re-evaluation against a different target.

> **Example: Partial skill carry-forward**
> A user targeting Staff Engineer has completed 60% of their roadmap, acquiring advanced system_design, advanced distributed_systems, and intermediate technical_leadership. They now decide to pivot to Engineering Manager. The new target requires intermediate system_design (already exceeded), entry distributed_systems (already exceeded), and advanced people_management + advanced stakeholder_communication (not yet acquired). The pivot should show: "You already meet 2 of 4 skill requirements for Engineering Manager. Your new roadmap starts at Stage 2 because of your existing technical foundation." Without pivot handling, the user starts from scratch and loses the value of 60% of their work.

**Internal Assessment**

> **Built today — the data layer already pivots; the recompute is silent, not absent** *(`trajectory_refinement.py` is live; `user_skills` + readiness loop build-status to confirm²)*
> `user_skills` accumulates proficiency and is not erased on goal change, and readiness recomputes against any new target from the existing proficiency data; goal changes are already live via `trajectory_refinement.py`. So a pivot *works today* — what is missing is surfacing and persistence, not the core recompute.

> **The adjustment — surface what already happens + preserve history**
> Three increments, all on top of the live recompute:
> 1. **Carry-forward summary (AI, ~2 days, Sprint 3)** — given `user_skills[]` + the new target, emit `carry_forward_summary` (met-vs-gap counts, start stage: *"You already meet 2 of 4 requirements — your roadmap starts at Stage 2"*). This is a *thin summary over the readiness recompute that already runs* — and it is the **same computation as Gap 4's roadmap-stacking re-credit** (credit accumulated skills against a new / next target). One mechanism serves both pivot and stacking.
> 2. **History preservation (backend)** — snapshot the prior trajectory state before the change so the user can see and compare their previous path. A persistence add, not new logic.
> 3. **Carry-forward UX (frontend)** — render the crediting and the history.
>
> **Trigger:** explicit goal change is live (refinement); the *monthly-pulse-detected* pivot trigger depends on Gap 12 (Pulse). The explicit path ships independently; the pulse-triggered path waits on Pulse.

---

## Reference Matrix

Complete mapping of Platform Blueprint requirements to coverage in the current technical approach. Use alongside the Blueprint document for detailed specifications of each requirement.

> **Note — this matrix reflects coverage in the v2 *document* (the client's starting lens), not our reworked verdict.** The ❌/⚠️ marks describe what the Revised Technical Approach v2 *document* states, which is why several read "Not addressed" despite shipped or designed capability. Our reconciled position per gap — built vs incremental vs CR, with the reuse patterns — is the **Summary table** and the **Gap Areas** cards above, not this matrix. Read this column as "what the document said," and the gap cards as "what is actually true."

| Blueprint Requirement | Technical Approach Coverage | Blueprint Tab |
|---|---|---|
| **Profiling & Assessment** | | |
| Resume parsing with skill pre-fill | ✅ Covered — Questionnaire references resume pre-fill | Progressive Profiling |
| BARS skill proficiency assessment (0-3, domain-contextualized) | ✅ Covered — Full methodology on Questionnaire tab | Progressive Profiling |
| Unified skill taxonomy (all entities use same skill_key) | ✅ Covered — Core architecture decision | All |
| Multi-horizon aspiration model (short + long term) | ❌ Gap — No aspiration capture specified | Progressive Profiling |
| Progressive profiling across 6 journey phases | ⚠️ Gap #9 — Skills only, not full profiling | Progressive Profiling |
| Post-selection constraint capture (hours, budget, dip tolerance) | ❌ Gap — Not specified | Progressive Profiling |
| **Trajectory Engine** | | |
| Trajectory retrieval mechanism (vertical + domain switch) | ❌ Gap #1 — One-line reference only | Trajectory Engine |
| 4-step retrieval hierarchy (KB direct to full LLM) | ❌ Gap #2 — Not addressed | Trajectory Engine |
| LLM output guardrails (6 validation checks) | ❌ Gap #2 — Not addressed | Trajectory Engine |
| KB growth pipeline (candidate logging, review, promotion) | ❌ Gap #3 — Not addressed | Trajectory Engine |
| Multiple trajectory options (2-3 per user) | ❌ Gap #5 — Singular "catalog path" | Trajectory Engine |
| Reality calibration for unrealistic aspirations | ❌ Gap #4 — Not addressed | Edge Cases |
| Bridge role paths for domain switches | ❌ Gap #6 — Not addressed | Trajectory Engine |
| Confidence transparency (Curated / Grounded / AI-Assisted) | ❌ Gap #7 — Not addressed | Trajectory Engine |
| Salary trajectory per option (curve with dip and recovery) | ⚠️ Gap #14 — Role-level only | Trajectory Engine |
| KB hit rate tracking (60% launch, 85%+ month 6) | ❌ Gap — Not addressed | Trajectory Engine |
| **Adaptive Roadmap** | | |
| Milestone + activity structure | ✅ Covered — Full design on Milestones tab | Adaptive Roadmap |
| Skill gap-driven emphasis (front-load gaps) | ✅ Covered — Readiness drives emphasis | Adaptive Roadmap |
| Constraint-aware pacing (timeline per available hours) | ❌ Gap — Not specified | Adaptive Roadmap |
| AI impact embedded in milestone activities | ❌ Gap #8 — ai_automation_risk field only | AI Impact |
| Learning resource layer (resources linked to activities) | ❌ Gap #10 — Not addressed | Adaptive Roadmap |
| Tiered completion (self-attest to assessment) | ✅ Covered — 3-tier model | Adaptive Roadmap |
| **Expert Layer** | | |
| Skill-based Lifter matching | ✅ Covered — Full algorithm on Matching tab | Expert Layer |
| Bidirectional reputation + reliability | ✅ Covered — Full design on Reputation tab | Expert Layer |
| Session outcome capture (structured recommendations) | ⚠️ Gap #11 — Ratings only | Expert Layer |
| Expert input to roadmap insertion | ❌ Gap #11 — Not addressed | Expert Layer |
| **Engagement & Adaptation** | | |
| Daily/weekly/monthly/quarterly engagement rhythm | ❌ Gap #12 — Not addressed | Engagement |
| Stall detection + re-engagement | ❌ Gap #12 — Not addressed | Engagement |
| Monthly pulse check-in | ❌ Gap — Not addressed | Engagement |
| Pivot handling (goal change with skill carry-forward) | ❌ Gap #15 — Not addressed | Engagement |
| Edge case handling (7 defined scenarios) | ❌ Gap #13 — Not addressed | Edge Cases |
| **Cross-Cutting** | | |
| Career level taxonomy with ordered levels | ✅ Covered — Role levels exist | All |
| AI impact data per role/domain (quarterly refresh) | ⚠️ Gap #8 — Single field only | AI Impact |
| Compute-once caching strategy | ✅ Covered — Core principle | All |
| Structured before ML (phased approach) | ✅ Covered — Core principle | All |

> **Next step (client)**
> A revised technical approach addressing each of the 15 gap areas with implementation details, data model changes, and effort estimates. The Platform Requirements Blueprint serves as the specification for all requirements listed above.

---

## AI Service — Incremental Approach & Effort

> **⚠️ DEVELOPER TODO — this section predates the gap rework above; reconcile before quoting effort.**
> The tables below were written against the *original* gap framing. The gap cards above have since been reworked, which changes several AI deliverables. **Estimates intentionally left untouched — the AI engineer should revise scope and days, then delete this banner.** Deltas to fold in:
> - **Gap 2 + 7 → one deliverable.** Replace separate "guardrail validator" + "`source_confidence` tier" with the **single tiered-confidence classifier** (guardrail outcome + provenance + grounded-match score → fail-closed / `ai_assisted` / `data_grounded` / `curated`). Confirm whether the validator is net-new or already covered by the reflection agent (the ⚑ open flag). _‹fill: revised days›_
> - **Gap 6 — add a line.** Grounded bridge composition (feed retrieved neighbours into the existing fallback + "needs-bridge" routing) is a small Sprint-1 extension and is currently **missing from the sprint plan**. _‹fill: days›_
> - **Gap 4 → reframe.** Not just an `aspiration_realism_score`; the deliverable is **grounding + roadmap stacking** (grounded near-term target selection; thresholds are product config / client-specified, not AI-invented). _‹fill: revised scope + days›_
> - **Gap 14 → reframe.** Not a "year-by-year curve composer with dip heuristic"; it is **grounded-band assembly** — walk level/leg nodes, read each grounded band, place on timeline, emit `salary_curve[]` with per-segment confidence. Dip is emergent; only the rare orphan-dip is heuristic. _‹fill: revised days — likely ≤ current 3›_
> - **Gap 10 — add a line.** Grounded `resources[]` enrichment via `app/search/` with URL-validity check + persist-back to KB (KB-first, search-fallback). _‹fill: days›_
> - **Gap 15 → reframe.** `carry_forward_summary` is the **same computation as Gap 4 stacking re-credit** — scope them together, not as separate builds. _‹fill: combined days›_
> - **Gap 12 — soften.** Pulse is **functional-design + UX pending** (worker tech-design done); the "insight prompt pack" can only be scoped after the functional design pass. Mark as dependency, not a ready task. _‹fill: dependency note›_

**Scope:** `apps/AI` only. Excludes Node BFF, backend persistence, frontend UX, design workshops, and content ops — listed under "Not AI scope" below.

> **Headline for Santosh (AI slice)**
> The AI layer already covers retrieval, multi-path generation, catalog auto-growth, grounded salary (web search + LLM extract), and BARS internal APIs. Remaining **AI-only incremental work ≈ 18 engineer-days (~4 weeks)** across guardrails, confidence scoring, salary curves, realism detection, and two optional extensions.

### AI effort summary

| Sprint | Gaps (AI-relevant) | AI deliverable | Effort |
|---|---|---|---|
| **0 — Shipped** | 1, 3 (persist), 9 (core), TI | Hybrid retrieval, catalog fallback, grounded salary, BARS routes, DuckDuckGo search | Done |
| **1 — Trust signals** | 2, 7, 3 (telemetry) | Guardrail validator + fail-closed status; `source_confidence` tier; generation telemetry | 6 days |
| **2 — Salary intelligence** | 14 | Salary curve composer on path/trajectory JSON (dip + recovery from grounded facts) | 3 days |
| **3 — Realism & pivots** | 4, 13, 15 | `aspiration_realism_score`, edge-scenario tag, `carry_forward_summary` on goal change | 6 days |
| **4 — Optional** | 11, 12 (insights) | Session-notes → skill-tagged recommendations; Pulse insight prompt pack | 3 days |
| **Total AI incremental (Sprints 1–4)** | | | **~18 days** |

> **Estimation basis**
> AI engineer-days = FastAPI routes/schemas, LLM prompts, validation logic, unit tests, README/internal API docs. Assumes BFF calls existing `/internal/*` pattern. Does not include UI copy, GraphQL, or cron jobs.

### Already in apps/AI — no further AI build

| Gap | Capability | AI modules / routes |
|---|---|---|
| **1** | Trajectory retrieval | `hybrid_retrieve.py`, `movement_classify.py`, `bff_retrieval_gate.py`, `trajectory_catalog_fallback.py` |
| **3** | KB auto-growth on miss | `trajectory_catalog_fallback.py` + embedding backfill |
| **5** | Up to 4 path cards | `bff_trajectory_catalog.py` — comparison UI is not AI |
| **9** | BARS questionnaire intelligence | `app/baseline/*`, `/internal/baseline/*` |
| **14** (partial) | Grounded salary tiers | `app/grounding/salary_facts.py` |
| **12** (partial) | "This Week" curation | `trajectory_focus_curation.py` |
| TI Jun 2026 | Web search (no quota) | `app/search/` — DuckDuckGo default, SearXNG optional |

### Not AI service scope

| Gap | Client-visible gap | Owner | AI provides |
|---|---|---|---|
| **2** (UX) | "No reliable data" screen | Frontend + BFF | `generation_status` (Sprint 1) |
| **7** (UI) | Confidence badge on path cards | Frontend | `source_confidence` (Sprint 1) |
| **5** | Tradeoff comparison table | Frontend + BFF | Existing path JSON |
| **9** | Post-selection constraint screen | Frontend + backend | BARS APIs (done) |
| **12** | Pulse infra, stall cron, survey UI | Backend + frontend | Optional prompts (Sprint 4) |
| **11** | Accept/dismiss on roadmap | Backend + frontend | Optional extract API (Sprint 4) |
| **15** (UX) | Pivot history UI | Frontend + backend | `carry_forward_summary` (Sprint 3) |
| **4, 13** (UX) | Edge-case reframing screens | Design + frontend | Realism score (Sprint 3) |
| **3** (editorial) | KB review / promotion | Ops + admin | Telemetry only |

### AI — deferred / change request

| Gap | Why deferred from AI |
|---|---|
| **6** | Multi-hop bridge path composition — new trajectory graph + multi-leg planner |
| **8** | Full AI-impact layer across BARS, activities, trajectories, quarterly refresh |
| **10** | Learning resource catalog — content ops; future optional rank API |
| **11** (flywheel) | Lifter advice → default catalog activity |

### AI proposals — approach & effort

**Gap 2 — Generation guardrails (AI)** — *Validate LLM output; fail closed with structured status* — **3 days**

Post-generation validator in `trajectory_generation.py`: schema, timeline sanity, salary bounds vs grounded facts, canonical `skill_key`s. Return `generation_status`, `guardrail_errors[]`; one auto-retry then fail closed. Extend catalog fallback + `/internal/trajectory/generate-paths`.

**Gap 7 — Source confidence tier** — *curated / data_grounded / ai_assisted* — **2 days**

Classifier on existing signals (no extra LLM): catalog hit vs LLM fallback, grounded salary + source URLs + confidence score. Add `source_confidence` on path card payload from `bff_trajectory_catalog.py`.

**Gap 3 (lite) — Generation telemetry** — *Structured logs for demand analytics* — **1 day**

Extend `emit_json` in `trajectory_catalog_fallback.py`. Optional `GET /internal/trajectory/generation-stats` for top-N fingerprints.

**Gap 14 — Salary trajectory curve** — *Year-by-year curve from grounded facts + stages* — **3 days**

New `app/grounding/salary_curve.py`: movement-based dip heuristic, stage timeline, tier-1/tier-2 medians per year. Output `salary_curve[]` on grounded generation and path enrichment. Chart UI is not AI.

**Gaps 4 + 13 — Aspiration realism scorer** — *Detect unrealistic goals; tag edge scenario* — **4 days**

`app/services/aspiration_realism.py`: `aspiration_realism_score`, `edge_scenario` enum (7 Blueprint cases), `suggested_near_term_targets[]` via retrieval. Expose on `generate-paths`. Thresholds = product config. Reframing UX is not AI.

**Gap 15 — Carry-forward summary** — *Skill credit vs new target on pivot* — **2 days**

`/internal/trajectory/pivot-recalc` or extend refinement: input `user_skills[]` + new target → `carry_forward_summary` (met/gap counts, start stage). History UI is not AI.

**Gap 11 (optional) — Session recommendation extract** — *Notes → skill-tagged actions* — **2 days**

`POST /internal/expert/extract-recommendations` — 2–3 items with validated `skill_key`. Form + roadmap insert not AI.

**Gap 12 (optional) — Pulse insight prompt pack** — *Templates for monthly pulse + nudges* — **1 day**

Prompt + JSON schema library for insight types; consumed by backend Pulse service. Pub/Sub, DB, Home UI not AI.

### Recommended AI sprint plan

| Sprint | Effort | Focus |
|---|---|---|
| **Sprint 1 — Trust signals** | 6 days | Gaps 2, 7, 3-lite. Guardrails, confidence tier, telemetry. |
| **Sprint 2 — Salary curve** | 3 days | Gap 14. Builds on shipped grounded salary. |
| **Sprint 3 — Realism & pivot** | 6 days | Gaps 4, 13, 15. Realism scorer + carry-forward API. |
| **Sprint 4 — Optional** | 3 days | Gaps 11, 12 prompts if scheduled. |

> **Suggested ask to Santosh**
> Approve **AI Sprints 1–2 (9 days)** immediately — guardrails, confidence labels, salary curves. Sprint 3 after career-trajectories doc thresholds agreed. BFF/frontend wiring can follow once internal API contracts are frozen.

### AI decisions needed

| Decision | Blocks |
|---|---|
| Fail-closed on guardrail failure vs best-effort with `ai_assisted` label? | Gap 2 |
| Realism score thresholds (e.g. <40 triggers edge flow) | Gaps 4, 13 |
| Salary dip heuristics by movement type | Gap 14 |
| Include Sprint 4 in AI SOW? | Optional 3 days |
