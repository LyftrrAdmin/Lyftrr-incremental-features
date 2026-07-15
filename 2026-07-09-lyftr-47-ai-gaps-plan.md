# LYFTR-47 Adaptive Roadmap — AI Gaps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close LYFTR-47 AI-side gaps in `apps/AI`: full LLM monthly focus curation, AI-owned What Changed summaries on refine/drift, and batch-safe drift-regen hardening — with deterministic fallbacks for production reliability.

**Architecture:** Embed LLM capabilities into existing internal BFF endpoints (Approach 2). `curate-focus` becomes LLM-first monthly curation with deterministic hard fallback. `refine` and `drift-regen` return a required `changeSummary` grounded in structured before/after diffs. Drift-regen gains stage inference, LLM payload normalization parity with generate-milestones, empty-trajectory validation, and batch observability. Backend remains a thin persister for AI copy; overnight scheduling stays out of scope.

**Tech Stack:** FastAPI (`apps/AI`), Pydantic v2 schemas, existing `get_chat_provider()` (Vertex Gemini / vLLM / mock), pytest, structured JSON logging via `emit_json`.

**Ticket:** [LYFTR-47](https://app.plane.so/lyftrrdev/projects/407416ee-a798-4081-a2cd-c7b74914a890/issues/) — S2 Adaptive Roadmap  
**Decisions (brainstorm):** Close AI gaps only · Full LLM focus · AI-owned summaries · Drift harden + batch-safe · Embed into existing endpoints

---



## Research synthesis (alphaXiv)

Findings that constrain the design (cite when implementing prompts/tests):


| Theme                       | Paper                                                                                                                                                                                     | Implication for Lyftrr                                                                                                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Structured JSON reliability | [JSONSchemaBench](https://www.alphaxiv.org/abs/2501.10868)                                                                                                                                | Prefer strict schema + post-validate with Pydantic; constrained decoding helps but commercial APIs have uneven coverage — always parse → validate → fallback                            |
| Schema-following failures   | [Schema RL / SchemaBench](https://www.alphaxiv.org/abs/2502.18878)                                                                                                                        | Even strong models fail complex JSON; use short schemas, max-length fields, and fine-grained fallback (not binary fail)                                                                 |
| Faithful summaries          | [SCRPO self-critique](https://www.alphaxiv.org/abs/2512.05387), [Attribute-then-generate](https://www.alphaxiv.org/abs/2403.17104), [RefChecker](https://www.alphaxiv.org/abs/2405.14486) | Build a **diff fact list first**, then generate bullets only from those facts; optional critique pass; never invent salary/stage numbers not in the diff                                |
| Explainable plan changes    | [CausalX](https://www.alphaxiv.org/abs/2503.08051), [Plan explanations](https://www.alphaxiv.org/abs/1701.08317)                                                                          | Explanation should be causally tied to the mutation trigger (refine request / drift context), not post-hoc fluff                                                                        |
| Focus / next actions        | [Pxplore PLPP](https://www.alphaxiv.org/abs/2510.13215), [COREC re-rank](https://www.alphaxiv.org/abs/2511.17913)                                                                         | Candidate shortlist from roadmap graph + LLM select/rewrite top-3 is safer than unconstrained generation; we still do full LLM curation but **constrain candidates to open milestones** |
| Contrastive “what changed”  | [STRUM-LLM](https://www.alphaxiv.org/abs/2403.19710)                                                                                                                                      | Prefer faceted, attributable contrast rows over free prose                                                                                                                              |


**Production rules derived from research:**

1. Always validate LLM JSON with Pydantic; on failure → deterministic path (never 500 for parse errors unless timeout/rate-limit → 503).
2. What Changed: **attribute-then-generate** — compute structural facts, then LLM phrases them; drop any bullet that fails a fact-check against the fact list.
3. Focus: LLM may only choose/rewrite from open-milestone candidates (plus optional profile-aware polish); pad with deterministic ranker if LLM returns <3 valid items.
4. Drift overnight callers: catalog fallback must remain success path; log `used_llm`, `fallback_reason`, `current_stage_inferred`.

---



## Scope



### In scope (`apps/AI`)

1. **Monthly LLM focus curation** — 3 actions; stage weight + time remaining + pace in prompt/context; deterministic fallback.
2. **AI-owned** `changeSummary` — required on refine + drift-regen responses.
3. **Drift harden + batch-safe contract** — stage inference, normalize/enrich LLM path, `TRAJECTORY_EMPTY`, observability.



### Out of scope

- Backend BullMQ overnight scheduler, inactive-30d filter, FR-049 config module
- Frontend SSE / Rise badge component work
- Spec rewrite promoting Types 2/3 out of PI 3
- New `/summarize-changes` or `/adaptive-update` endpoints
- Fine-tuning / SCRPO training loops (inference-time grounding only)



### Backend companion notes (not this plan’s tasks)

Document for a follow-up ticket: persist `changeSummary` → `trajectory_update_changes`; prefer AI lines when present; send `estCompletionMonths` on curate-focus; map `thisMonthActions` (or dual-write) on roadmap API. AI ships contracts first.

---



## File map


| File                                                    | Responsibility                                                                                                                                   |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/AI/app/internal_trajectory_schemas.py`            | `ChangeSummaryLine`, `changeSummary` on refine/drift responses; monthly focus aliases; optional `horizon`; extend `PaceContext` / `DriftContext` |
| `apps/AI/app/services/trajectory_focus_curation.py`     | Keep deterministic ranker as fallback; export candidate builder                                                                                  |
| `apps/AI/app/services/trajectory_focus_llm.py`          | **New** — LLM monthly curation + validation + fallback                                                                                           |
| `apps/AI/app/services/trajectory_change_summary.py`     | **New** — fact extraction + LLM phrasing + faithfulness filter                                                                                   |
| `apps/AI/app/services/trajectory_drift.py`              | Stage inference, normalize/enrich, empty check, `changeSummary`, observability                                                                   |
| `apps/AI/app/services/trajectory_refinement.py`         | Attach required `changeSummary` after refine                                                                                                     |
| `apps/AI/app/services/trajectory_scoped_recalc.py`      | Re-curate focus via LLM path; optional summary later (not required this plan)                                                                    |
| `apps/AI/app/routers/internal_trajectory.py`            | Wire response models; pass new fields                                                                                                            |
| `apps/AI/app/services/trajectory_milestone_fallback.py` | Reuse `_normalize_llm_payload` / enrich helpers from drift                                                                                       |
| `apps/AI/tests/test_focus_curation.py`                  | Deterministic fallback still green                                                                                                               |
| `apps/AI/tests/test_focus_llm.py`                       | **New** — LLM success, parse fail → fallback, candidate constraint                                                                               |
| `apps/AI/tests/test_change_summary.py`                  | **New** — fact grounding, drop hallucinated bullets                                                                                              |
| `apps/AI/tests/test_drift_regen.py`                     | Stage inference, LLM success, normalize, empty trajectory, summary                                                                               |
| `apps/AI/tests/test_refine_trajectory_milestones.py`    | Assert `changeSummary` present                                                                                                                   |
| `apps/AI/README.md`                                     | Document contracts + ownership                                                                                                                   |
| `docs/ai-capabilities-inventory.md`                     | Mark LYFTR-47 AI items                                                                                                                           |


---



## Target contracts



### Focus (`CurateFocusResponse` + `detailsCache`)

```json
{
  "thisWeekActions": [
    { "action": "...", "stageName": "Foundation", "stageNumber": 1 }
  ],
  "thisMonthActions": [
    { "action": "...", "stageName": "Foundation", "stageNumber": 1 }
  ],
  "focusSource": "llm" | "deterministic_fallback"
}
```

- Keep `thisWeekActions` for backward compatibility; **dual-write** identical 3 items into `thisMonthActions` during transition (ticket wording = monthly).
- Exactly 3 items; `action` ≤ 200 chars.
- LLM prompt inputs: open-milestone candidates (top 12 from deterministic scorer), `PaceContext` (including `estCompletionMonths`, `sessionsCount`), profile, current stage.



### What Changed (refine + drift responses)

```json
{
  "stages": [],
  "detailsCache": {},
  "changeSummary": [
    {
      "line": "New skill gap added at Stage 2",
      "rationale": "Refine asked to emphasize cloud skills after your last sessions",
      "category": "skill_gap",
      "factIds": ["skill_gap:aws"]
    }
  ],
  "significant": true
}
```

- `changeSummary` **required** (may be `[]` only when `significant=false`).
- `significant` is AI-owned for this close-out (user chose AI-owned summaries); backend may still override later.
- Categories: `skill_gap` | `milestone` | `stage` | `salary` | `timeline` | `skills` | `other`.
- Max 5 lines; each `line` ≤ 160 chars; `rationale` ≤ 200 chars.
- Pipeline: extract facts → LLM phrase → drop lines whose `factIds` are missing from fact set.



### Drift batch-safe extras (logs + errors)

- `422 TRAJECTORY_EMPTY` if `currentTrajectory.stages` empty.
- Logs: `used_llm`, `fallback_reason`, `current_stage_inferred`, `stage_count`, `change_summary_count`.

---



## Task breakdown



### Task 1: Schemas for change summary + monthly focus

**Files:**

- Modify: `apps/AI/app/internal_trajectory_schemas.py`
- Test: `apps/AI/tests/test_internal_trajectory_schemas.py` (create if missing) or extend route contract tests

- [ ] **Step 1: Write failing schema tests** for `ChangeSummaryLine`, `Refine`/`Drift` response requiring `changeSummary`, and `thisMonthActions` dual field on `CurateFocusResponse`.
- [ ] **Step 2: Run tests — expect FAIL**

```bash
cd apps/AI && python -m pytest tests/test_internal_trajectory_schemas.py -v
```

- [ ] **Step 3: Implement schema types**

```python
class ChangeSummaryLine(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    line: str = Field(..., max_length=160)
    rationale: str = Field(default="", max_length=200)
    category: Literal[
        "skill_gap", "milestone", "stage", "salary", "timeline", "skills", "other"
    ] = "other"
    fact_ids: List[str] = Field(default_factory=list, alias="factIds")

# Add to DriftRegenResponse + refine response model (or wrap refine return):
# change_summary: List[ChangeSummaryLine] = Field(..., alias="changeSummary")
# significant: bool = True

# CurateFocusResponse: add thisMonthActions (same shape), optional focusSource
```

- [ ] **Step 4: Run tests — expect PASS**

- [ ] **Step 5: Commit**

```bash
git add apps/AI/app/internal_trajectory_schemas.py apps/AI/tests/
git commit -m "feat(ai): add changeSummary and monthly focus schema contracts for LYFTR-47"
```

---



### Task 2: Structural fact extractor for What Changed

**Files:**

- Create: `apps/AI/app/services/trajectory_change_facts.py`
- Create: `apps/AI/tests/test_change_facts.py`

- [ ] **Step 1: Write failing tests** for fact extraction covering: new skill gap, milestone name set change, stage count change, salary band change in `yearByYear`, timeline label change ≥4 weeks heuristic (parse months/weeks when possible; else emit `timeline_label_changed` fact).
- [ ] **Step 2: Run — expect FAIL**

```bash
cd apps/AI && python -m pytest tests/test_change_facts.py -v
```

- [ ] **Step 3: Implement** `extract_trajectory_change_facts(before, after) -> list[ChangeFact]`

Each fact: `{ id, category, payload }` e.g. `id="skill_gap:system-design"`. Pure Python, no LLM. Mirror backend significance ideas but stay AI-owned.

- [ ] **Step 4: Run — expect PASS**

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(ai): extract grounded trajectory change facts for What Changed"
```

---



### Task 3: LLM change summary (attribute-then-generate)

**Files:**

- Create: `apps/AI/app/services/trajectory_change_summary.py`
- Create: `apps/AI/tests/test_change_summary.py`

- [ ] **Step 1: Write failing tests**
  - Mock chat returns bullets with valid `factIds` → kept
  - Bullet references unknown `factId` → dropped
  - Empty facts → `significant=False`, `changeSummary=[]` without calling LLM
  - LLM parse failure → template lines from facts (deterministic phrasing), still valid schema
- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement** `async def summarize_trajectory_changes(...)`
  - Inputs: before, after, trigger (`refine` | `drift`), optional `refinement_request` / `drift_context`, profile
  - Steps: extract facts → if none: return empty → else LLM with system prompt: only use provided facts; return JSON array → validate → filter by `factIds` ⊆ fact set → cap 5
  - Deterministic template fallback: `f"{category}: {payload_human}"` per fact
- [ ] **Step 4: Run — expect PASS**
- [ ] **Step 5: Commit**

```bash
git commit -m "feat(ai): add grounded LLM What Changed summarizer with fact filter"
```

---



### Task 4: Wire `changeSummary` into refine

**Files:**

- Modify: `apps/AI/app/services/trajectory_refinement.py` (end of refine pipeline ~548)
- Modify: `apps/AI/app/routers/internal_trajectory.py` (response model if needed)
- Modify: `apps/AI/tests/test_refine_trajectory_milestones.py`

- [ ] **Step 1: Write failing test** — refine with mocked LLM for milestones + summarizer returns at least one change when skill gaps differ.
- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: After enrich + focus apply, call `summarize_trajectory_changes(before=current_trajectory, after=payload, trigger="refine", refinement_request=...)` and attach `changeSummary` + `significant` to return dict.
- [ ] **Step 4: Run refine tests — expect PASS**
- [ ] **Step 5: Commit**

```bash
git commit -m "feat(ai): require changeSummary on trajectory refine responses"
```

---



### Task 5: LLM monthly focus curation

**Files:**

- Create: `apps/AI/app/services/trajectory_focus_llm.py`
- Modify: `apps/AI/app/services/trajectory_focus_curation.py` (export candidate list helper; keep `curate_focus_actions` as fallback)
- Modify: `apps/AI/app/routers/internal_trajectory.py` (`curate-focus` handler)
- Create: `apps/AI/tests/test_focus_llm.py`

- [ ] **Step 1: Write failing tests**
  - LLM returns 3 actions from candidate IDs → used; `focusSource=llm`
  - LLM invents stage not in candidates → rejected; fallback fills
  - LLM unavailable / mock → deterministic fallback; `focusSource=deterministic_fallback`
  - Pace fields (`estCompletionMonths`, `sessionsCount`) appear in prompt text (unit test on prompt builder)
- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement LLM curation**
  - Build top-12 candidates via existing scorer (extend scorer to use `estCompletionMonths` urgency + `sessionsCount` engagement boost — small deterministic improvement even for fallback)
  - Prompt: pick exactly 3; rewrite action text ≤200 chars; must reference candidate stageNumber/stageName
  - Dual-write `thisWeekActions` + `thisMonthActions`
  - Update `apply_focus_to_details_cache` to call LLM path when `_llm_available()`, else deterministic
- [ ] **Step 4: Run focus tests — expect PASS**

```bash
cd apps/AI && python -m pytest tests/test_focus_curation.py tests/test_focus_llm.py -v
```

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(ai): LLM monthly focus curation with deterministic fallback"
```

---



### Task 6: Drift — stage inference + empty trajectory + observability

**Files:**

- Modify: `apps/AI/app/services/trajectory_drift.py`
- Modify: `apps/AI/tests/test_drift_regen.py`

- [ ] **Step 1: Write failing tests**
  - Empty `currentTrajectory.stages` → 422 `TRAJECTORY_EMPTY`
  - Stage 1 done / stage 2 in progress → focus `stageNumber == 2` (not hardcoded 1)
  - Optional: `driftContext.currentStageNumber` if added to schema overrides inference
- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement**
  - Validate stages non-empty before LLM/catalog
  - After `_merge_current_progress`, infer stage via `_infer_current_stage_number` from focus module
  - Add optional `currentStageNumber` on `DriftContext`
  - Expand `bff.drift_regen.done` logs
- [ ] **Step 4: Run — expect PASS**
- [ ] **Step 5: Commit**

```bash
git commit -m "fix(ai): drift-regen stage inference, empty check, batch logs"
```

---



### Task 7: Drift — LLM path normalize/enrich parity + changeSummary

**Files:**

- Modify: `apps/AI/app/services/trajectory_drift.py`
- Modify: `apps/AI/app/services/trajectory_milestone_fallback.py` (export normalize/enrich helpers if private)
- Modify: `apps/AI/tests/test_drift_regen.py`

- [ ] **Step 1: Write failing tests**
  - Mock LLM success returns sparse stages → after path has enriched fields / default detailsCache keys
  - Malformed LLM → catalog fallback
  - Timeout → 503 `LLM_UNAVAILABLE`
  - Response includes `changeSummary` (may be empty if no structural delta vs current)
- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement**
  - On LLM success: `_normalize_llm_payload` → `enrich_milestones_payload` → merge progress → LLM focus → `summarize_trajectory_changes`
  - Merge `detailsCache` base from current trajectory then patch (preserve skillGaps/yearByYear when LLM omits)
  - Strengthen system prompt with catalog snippet (load by `catalogTrajectoryId`) when available
- [ ] **Step 4: Run — expect PASS**
- [ ] **Step 5: Commit**

```bash
git commit -m "feat(ai): drift LLM normalize/enrich parity and changeSummary"
```

---



### Task 8: Plumb pace through embed call sites

**Files:**

- Modify: `apps/AI/app/services/trajectory_scoped_recalc.py`
- Modify: `apps/AI/app/services/trajectory_refinement.py` (if not already)
- Modify: `apps/AI/app/services/bff_trajectory_catalog.py` (if applicable)
- Tests: scoped + refine focus source smoke tests

- [ ] **Step 1: Write failing test** — scoped-recalc with progress in event context passes non-default pace into focus (assert log or `thisMonthActions` stage bias).
- [ ] **Step 2: Implement pace construction at each embed site (best-effort from trajectory + event).**
- [ ] **Step 3: Run scoped/refine/focus tests — PASS**
- [ ] **Step 4: Commit**

```bash
git commit -m "feat(ai): plumb PaceContext into focus curation call sites"
```

---



### Task 9: Docs + inventory

**Files:**

- Modify: `apps/AI/README.md` (scoped-recalc / drift / curate-focus / refine sections)
- Modify: `docs/ai-capabilities-inventory.md`

- [ ] **Step 1: Document** new response fields, AI ownership of `changeSummary`/`significant`, monthly dual-write, fallback rules, batch caller expectations (retry 503; treat catalog fallback as success).
- [ ] **Step 2: Update inventory** — mark LYFTR-47 AI items implemented / partial; note backend wiring still required for overnight drift + persist summary.
- [ ] **Step 3: Commit**

```bash
git commit -m "docs(ai): LYFTR-47 Adaptive Roadmap AI contracts and inventory"
```

---



### Task 10: Full AI regression gate

- [ ] **Step 1: Run full AI test suite**

```bash
cd apps/AI && python -m pytest tests/test_focus_curation.py tests/test_focus_llm.py tests/test_change_facts.py tests/test_change_summary.py tests/test_drift_regen.py tests/test_refine_trajectory_milestones.py tests/test_scoped_recalc.py tests/test_internal_trajectory_routes.py -v
```

Expected: all PASS

- [ ] **Step 2: Manual smoke (optional)** — with `LLM_CHAT_PROVIDER=mock`, hit curate-focus / refine / drift-regen via existing internal key; confirm schema.

- [ ] **Step 3: Final commit if any fixups**

---



## Acceptance criteria (AI)


| #   | Criterion                                                          | How to verify                            |
| --- | ------------------------------------------------------------------ | ---------------------------------------- |
| A1  | Exactly 3 monthly focus actions from LLM when provider available   | `test_focus_llm` + curate-focus response |
| A2  | Deterministic fallback when LLM fails                              | `focusSource=deterministic_fallback`     |
| A3  | Focus uses stage + time remaining + pace signals in prompt/scoring | Prompt unit test + scorer tests          |
| A4  | Refine returns grounded `changeSummary`                            | Refine test with fact filter             |
| A5  | Drift-regen returns `changeSummary` + correct stage focus          | Drift tests                              |
| A6  | Empty trajectory → 422                                             | Drift test                               |
| A7  | LLM drift path normalized/enriched                                 | Drift LLM success test                   |
| A8  | Hallucinated summary bullets dropped                               | `test_change_summary`                    |
| A9  | README + inventory updated                                         | Doc review                               |


---



## Suggested implementation order

1. Schemas (Task 1)
2. Change facts + summarizer (Tasks 2–3)
3. Wire refine (Task 4)
4. Focus LLM (Task 5)
5. Drift harden (Tasks 6–7)
6. Pace plumbing (Task 8)
7. Docs + regression (Tasks 9–10)

---



## Follow-up tickets (backend / FE — do not implement here)

1. Persist AI `changeSummary` → `trajectory_update_changes` / notifications; set `trajectory_updated` from AI `significant` (or keep backend gate).
2. Overnight BullMQ drift job + inactive 30d + thresholds.
3. Roadmap API expose `thisMonthActions`; replace hardcoded FE cards.
4. Wire scoped-recalc triggers + optional `changeSummary` on scoped path.
5. FE subscribe to `/api/trajectory/updates` SSE.

---



## References

- Plane: LYFTR-47 Adaptive Roadmap  
- Spec deferral: `specs/006-ai-payments-gamification/spec.md` (Types 2 & 3 → PI 3)  
- Existing AI: `trajectory_focus_curation.py`, `trajectory_drift.py`, `trajectory_scoped_recalc.py`, `trajectory_refinement.py`  
- Research: JSONSchemaBench (2501.10868), Schema RL (2502.18878), SCRPO (2512.05387), Attribute-then-generate (2403.17104), CausalX (2503.08051), Pxplore (2510.13215), COREC (2511.17913), STRUM-LLM (2403.19710)

