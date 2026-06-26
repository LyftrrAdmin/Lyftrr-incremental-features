# Design: Adaptive baseline questionnaire (Gap 3) — FROZEN

**Status:** Design — **frozen 2026-06-14** (approach locked; design only, no code/migrations)
**Covers:** Gap 3 from [proposal gap analysis](./proposal-gap-analysis.md) — first-time baseline only (no scored assessments)
**Feeds:** [`user_skills` + readiness](./data-model-role-profiles-and-proficiency.md) · retrieval router (movement classification, [improvements.md](./improvements.md)) · adaptive roadmap

---

## Why this doc

The baseline questionnaire is the **input** to everything else: it produces the user's per-skill proficiency (Gap 2), the intent fields the router needs (vertical vs switch), and the constraints the roadmap personalizes against. Without it, readiness has nothing to compute from.

Scope (locked):
- **First-time baseline only.** Proficiency is **self-reported** via behavioral anchors — **no scored assessment** at baseline (assessments refine it later, at milestones).
- **Structured output** — every answer maps to a typed field; no free text enters the retrieval index.
- **Design only** — no code, no migrations.

---

## Current state

Onboarding today is **fixed step-screens** (`RiserStepData` / `LifterStepData`, Zustand + localStorage): static sequence collecting role, company, skills (keys, **no proficiency**), target, ambition, industry, function. Not progressive, no adaptivity, no proficiency capture. Gap 3 is net-new but reuses these fields.

---

## Approach (FROZEN): grounded QnA chatbot, not a question bank

A curator-authored question bank across 100+ roles is not feasible to build. So the questionnaire is a **QnA chatbot that generates questions on the fly**, grounded in structured inputs.

**What scales is the skill list per role, which we already have** (the role profile's expected skills — Gap 1 / trajectory `key_skills`). We never author questions per role; the LLM generates them from `(role context, skills to assess)`.

**Grounding (why LLM generation is safe here):** the proposal's "no LLM invention" rule is about *facts/market claims* (salaries, etc.) — not question phrasing. This flow is bounded on both ends:
- **Input** = our structured skill list (from the role model) + the user's domain/track.
- **Output** = structured `proficiency 0–3` per `skill_key`.
- The LLM only does the conversational middle (phrasing questions + behavioral anchors). It never asserts market facts and never writes free text into the profile.

---

## Three layers of adaptiveness

1. **Which skills to ask** — `expected − known`: skip skills we already have a proficiency for (resume parse, prior answers, earlier in the chat). Narrows to unknowns and adjusts as answers come in.
2. **The anchor ladder per skill is contextualized to the user's domain/track** — Python×engineering ≠ Python×data-science. *(see BARS below)*
3. **Where "ready" sits on the ladder is set by the role** — `role_level_skills` says this role expects e.g. Python at *advanced*, so the gap is the user's anchor choice vs that bar.

---

## BARS self-rating (behaviorally-anchored)

Instead of an abstract "rate yourself 1–3," each skill is presented as concrete **"I can do X"** statements; the user picks the one that fits. This anchors the self-rating and curbs inflation.

**The anchors are domain-contextualized.** Example — **Python**:

| Level | Engineering track | Data-science track |
|---|---|---|
| 1 (entry) | Write basic syntax, use standard packages | Write scripts, basic pandas |
| 2 (intermediate) | OOP, modules, data structures | numpy/pandas wrangling, notebooks, viz |
| 3 (advanced) | Build production apps/APIs, async, packaging | Feature pipelines, productionized ML, optimization |

Mapping to the unified 0–3 scale ([role/proficiency doc](./data-model-role-profiles-and-proficiency.md)): **0 = "haven't used it"**, 1/2/3 = the three statements (entry/intermediate/advanced). The role's expected proficiency from `role_level_skills` marks the "ready" bar; **per-skill gap = `max(0, expected − chosen)`**.

---

## Anchor ladders — keyed by `(skill × domain/track)`

The anchor ladder is a property of **`(skill_key, domain/track)`**, not per-role:

- **Not per-role** (SDE-1…Staff each) — explodes and repeats the same ladder.
- **Not per-skill-only** — loses the DS-vs-SWE distinction.
- **`(skill × domain/track)`** — one ladder for "Python in data-science," reused across every level in that track; the role just sets where "ready" is.

The user's domain/track comes from their **resolved role** (taxonomy track + trajectory function/industry), already available.

**Ladders are LLM-generated and cached** (no hand-authoring):

| Cached anchor record | Purpose |
|---|---|
| `skill_key` + `domain/track` | the key |
| ordered behavioral statements (levels 1–3) | the ladder shown to the user |
| `generated_by` / `reviewed` | provenance; high-traffic ladders can be curator-reviewed |
| `generated_at` | for invalidation when the skill/taxonomy changes |

Generate once per `(skill × domain)`, reuse on repeat (consistent across users in a domain, cheap, and reviewable for the top skills). Still zero per-role authoring.

---

## The simple logic

```
context   = resolved role (+ target) + role's expected skills (role_level_skills) + user's domain/track
known     = skills we already have a proficiency for (resume parse / prior answers / earlier in chat)
to_assess = expected_skills − known                 # adaptiveness #1

loop while to_assess not empty (and user continues):
    pick next skill from to_assess
    ladder = cached_anchors(skill, domain) or LLM-generate+cache   # adaptiveness #2
    chatbot presents the behavioral anchors (LLM phrases the turn)
    user picks the statement that fits  → proficiency 0–3
    gap = max(0, role_expected(skill) − chosen)                    # adaptiveness #3
    write user_skills(skill_key, proficiency, source='baseline_questionnaire', assessed_at)
    drop skill from to_assess; adjust next turn by the answer
```

No bank, no per-role authoring, inherently adaptive. The only authored data is the skill taxonomy + role→skill mapping (Gap 1).

---

## Tier scope for baseline

| Tier | In this pass? | Why |
|---|---|---|
| **T1 Core** (identity, role, city/salary band, aspiration) | ✅ | Routing + role resolution; mostly already in onboarding |
| **Skill self-rating (BARS)** | ✅ | Produces `user_skills` (Gap 2) |
| **T2 Intent** (target domain, openness to switch) — *light* | ✅ | Router needs `openness_to_domain_switch` + target |
| **T3 Execution** (learning hours/week, budget, constraints) — *light* | ✅ | Adaptive roadmap personalizes against these |
| **T4 Pulse** + scored assessments | ❌ deferred | Milestone-time, not baseline |

---

## How the output drives the rest

```
baseline questionnaire
  ├─ BARS skill ratings ─────► user_skills (0–3) ──► readiness (vs role_level_skills) ──► adaptive roadmap
  ├─ intent (target, openness_to_domain_switch) ─► retrieval router: vertical vs switch (movement classification)
  └─ constraints (hours/week, budget, notice, family) ─► roadmap personalization (pace, effort, sequencing)
```

---

## Guardrails

- LLM generates **questions + behavioral anchors only** — never market/facts, never free text into the profile.
- Output is **constrained to typed fields** (`user_skills` proficiency + enumerated intent/constraint fields).
- Cached `(skill × domain)` anchors give **consistency** and an **optional curator-review** surface for high-traffic skills.
- `user_skills.source = 'baseline_questionnaire'` marks these as self-reported, so the later milestone **assessment** can override with a measured score and readiness can weight confidence.

---

## Open points / decisions

1. **Replace vs layer onto onboarding** *(recommend: replace/extend).* The adaptive baseline should **become** the Riser onboarding (it already collects most fields), enriched with BARS proficiency + switch-intent + light constraints, reusing existing fields and the "both" path.
2. **Domain/track source** — confirmed available from the resolved role (taxonomy track + trajectory function/industry); resolution edge cases (unresolved role) fall back to a generic ladder.
3. **Anchor cache invalidation** — regenerate when a skill's definition or the taxonomy changes (`generated_at` vs taxonomy version).
4. **"Known" definition** — a skill counts as known (skippable) only when we have a *proficiency*, not mere existence; a skill listed without proficiency is still rated.
5. **Anchor review ownership** — which high-traffic `(skill × domain)` ladders get curator review, and by whom.

---

## Revision log

| Date | Change |
|------|--------|
| 2026-06-14 | Initial draft (curated bank + deterministic/SLM phasing) |
| 2026-06-14 | **Frozen.** Replaced bank with grounded LLM-generated QnA chatbot; BARS self-rating; anchor ladders keyed by `(skill × domain/track)`, LLM-generated + cached; three adaptiveness layers; skip-known loop; `role_level_skills` sets the expected bar |
