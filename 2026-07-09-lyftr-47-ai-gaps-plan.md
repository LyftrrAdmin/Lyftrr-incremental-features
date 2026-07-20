# LYFTR-47 Adaptive Roadmap — AI Gaps Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close LYFTR-47 AI-side gaps in `apps/AI`: full LLM monthly focus curation, AI-owned What Changed summaries on refine/drift, batch-safe drift-regen hardening, **rule-based schema reflection before hard fallback**, and a **real LLM observability layer (Langfuse + Vertex)** — with deterministic fallbacks for production reliability.

**Architecture:** Embed LLM capabilities into existing internal BFF endpoints (Approach 2). `curate-focus` becomes LLM-first monthly curation with deterministic hard fallback. `refine` and `drift-regen` return a required `changeSummary` grounded in structured before/after diffs. Drift-regen gains stage inference, LLM payload normalization parity with generate-milestones, empty-trajectory validation, and batch observability. **Schema reliability:** on Pydantic/schema validation failure, a shared rule-based reflection node feeds structured errors back to the same agent for up to N regenerations (pattern: `baseline/anchor_generator.py`), then deterministic/catalog fallback — never one-shot fail→fallback without reflection. **Observability:** Langfuse traces/generations for all `ChatProvider.complete` calls + Vertex GenAI/VertexAI OpenTelemetry instrumentation; keep `emit_json` for batch product events. Backend remains a thin persister for AI copy; overnight scheduling stays out of scope.

**Tech Stack:** FastAPI (`apps/AI`), Pydantic v2 schemas, existing `get_chat_provider()` (Vertex Gemini / vLLM / mock), pytest, structured JSON logging via `emit_json`, **Langfuse Python SDK** (`langfuse` + `@observe` / generations), **OpenInference Vertex/Google GenAI instrumentors** for Vertex spans into Langfuse.

**Ticket:** [LYFTR-47](https://app.plane.so/lyftrrdev/projects/407416ee-a798-4081-a2cd-c7b74914a890/issues/) — S2 Adaptive Roadmap  
**Decisions (brainstorm):** Close AI gaps only · Full LLM focus · AI-owned summaries · Drift harden + batch-safe · Embed into existing endpoints  
**Review feedback (Bala):** Schema reliability needs rule-based reflection (validate fail → return to agent) · Plan’s “observability” was only batch logs — add Langfuse / Vertex AI tracing

---



## Research synthesis (alphaXiv)

Findings that constrain the design (cite when implementing prompts/tests):


| Theme                       | Paper                                                                                                                                                                                     | Implication for Lyftrr                                                                                                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Structured JSON reliability | [JSONSchemaBench](https://www.alphaxiv.org/abs/2501.10868)                                                                                                                                | Prefer strict schema + post-validate with Pydantic; constrained decoding helps but commercial APIs have uneven coverage — always parse → validate → **reflect** → fallback              |
| Schema-following failures   | [Schema RL / SchemaBench](https://www.alphaxiv.org/abs/2502.18878)                                                                                                                        | Even strong models fail complex JSON; use short schemas, max-length fields, rule-based error feedback to agent, then fine-grained fallback (not binary fail)                            |
| Faithful summaries          | [SCRPO self-critique](https://www.alphaxiv.org/abs/2512.05387), [Attribute-then-generate](https://www.alphaxiv.org/abs/2403.17104), [RefChecker](https://www.alphaxiv.org/abs/2405.14486) | Build a **diff fact list first**, then generate bullets only from those facts; optional critique pass; never invent salary/stage numbers not in the diff                                |
| Explainable plan changes    | [CausalX](https://www.alphaxiv.org/abs/2503.08051), [Plan explanations](https://www.alphaxiv.org/abs/1701.08317)                                                                          | Explanation should be causally tied to the mutation trigger (refine request / drift context), not post-hoc fluff                                                                        |
| Focus / next actions        | [Pxplore PLPP](https://www.alphaxiv.org/abs/2510.13215), [COREC re-rank](https://www.alphaxiv.org/abs/2511.17913)                                                                         | Candidate shortlist from roadmap graph + LLM select/rewrite top-3 is safer than unconstrained generation; we still do full LLM curation but **constrain candidates to open milestones** |
| Contrastive “what changed”  | [STRUM-LLM](https://www.alphaxiv.org/abs/2403.19710)                                                                                                                                      | Prefer faceted, attributable contrast rows over free prose                                                                                                                              |


**Production rules derived from research:**

1. Always validate LLM JSON with Pydantic; on failure → **rule-based reflection** (feed validation errors back to the agent, regenerate up to `MAX_SCHEMA_REFLECT=2`) → then deterministic/catalog path. Never 500 for parse/schema errors; timeout/rate-limit → 503.
2. What Changed: **attribute-then-generate** — compute structural facts, then LLM phrases them; drop any bullet that fails a fact-check against the fact list. Reflection also applies when the phrased JSON fails schema (not for individual hallucinated bullets — those are filtered, not re-prompted unless the whole payload is invalid).
3. Focus: LLM may only choose/rewrite from open-milestone candidates (plus optional profile-aware polish); pad with deterministic ranker if LLM returns <3 valid items after reflection.
4. Drift overnight callers: catalog fallback must remain success path **after** reflection exhausted; log `used_llm`, `fallback_reason`, `current_stage_inferred`, `reflect_attempts`.
5. Observability is a first-class layer: every LLM completion is a Langfuse generation; Vertex provider path also emits Vertex/GenAI OTEL spans; product batch fields stay on `emit_json`.

---



## Scope



### In scope (`apps/AI`)

1. **Monthly LLM focus curation** — 3 actions; stage weight + time remaining + pace in prompt/context; deterministic fallback.
2. **AI-owned** `changeSummary` — required on refine + drift-regen responses.
3. **Drift harden + batch-safe contract** — stage inference, normalize/enrich LLM path, `TRAJECTORY_EMPTY`, batch log fields.
4. **Rule-based schema reflection node** — shared validate→reflect→retry helper used by focus LLM, change-summary LLM, and drift-regen LLM paths (generalize BARS `anchor_generator` loop).
5. **LLM observability layer** — Langfuse + Vertex OpenTelemetry instrumentation around chat completions; scores/metadata for reflection + fallback.



### Out of scope

- Backend BullMQ overnight scheduler, inactive-30d filter, FR-049 config module
- Frontend SSE / Rise badge component work
- Spec rewrite promoting Types 2/3 out of PI 3
- New `/summarize-changes` or `/adaptive-update` endpoints
- Fine-tuning / SCRPO training loops (inference-time grounding only)
- Full Langfuse eval datasets / prompt management UI (tracing + scores only in this close-out)
- Replacing `emit_json` product logs (they remain; Langfuse does not substitute batch caller fields)



### Backend companion notes (not this plan’s tasks)

Document for a follow-up ticket: persist `changeSummary` → `trajectory_update_changes`; prefer AI lines when present; send `estCompletionMonths` on curate-focus; map `thisMonthActions` (or dual-write) on roadmap API. AI ships contracts first.

---



## File map


| File                                                    | Responsibility                                                                                                                                   |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/AI/app/internal_trajectory_schemas.py`            | `ChangeSummaryLine`, `changeSummary` on refine/drift responses; monthly focus aliases; optional `horizon`; extend `PaceContext` / `DriftContext` |
| `apps/AI/app/services/llm_schema_reflect.py`            | **New** — shared rule-based reflection node: parse → Pydantic validate → on fail append errors → re-call agent ≤ N → else raise for caller fallback |
| `apps/AI/app/services/trajectory_focus_curation.py`     | Keep deterministic ranker as fallback; export candidate builder                                                                                  |
| `apps/AI/app/services/trajectory_focus_llm.py`          | **New** — LLM monthly curation + reflection + validation + fallback                                                                              |
| `apps/AI/app/services/trajectory_change_summary.py`     | **New** — fact extraction + LLM phrasing + faithfulness filter + schema reflection                                                               |
| `apps/AI/app/services/trajectory_drift.py`              | Stage inference, normalize/enrich, empty check, `changeSummary`, batch logs, reflection before catalog fallback                                    |
| `apps/AI/app/services/trajectory_refinement.py`         | Attach required `changeSummary` after refine                                                                                                     |
| `apps/AI/app/services/trajectory_scoped_recalc.py`      | Re-curate focus via LLM path; optional summary later (not required this plan)                                                                    |
| `apps/AI/app/routers/internal_trajectory.py`            | Wire response models; pass new fields                                                                                                            |
| `apps/AI/app/services/trajectory_milestone_fallback.py` | Reuse `_normalize_llm_payload` / enrich helpers from drift                                                                                       |
| `apps/AI/app/observability.py`                          | Keep `emit_json`; add thin Langfuse helpers (session/metadata from `correlation_id_var`)                                                         |
| `apps/AI/app/llm/tracing.py`                            | **New** — Langfuse init (env-gated) + wrap `ChatProvider.complete`; Vertex/GenAI instrumentor bootstrap                                          |
| `apps/AI/app/llm/factory.py`                            | Return traced chat provider when Langfuse enabled                                                                                                |
| `apps/AI/app/config.py`                                 | `LANGFUSE_*`, `LLM_TRACING_ENABLED`, reflection max attempts setting                                                                             |
| `apps/AI/app/main.py`                                   | Bootstrap Vertex OTEL instrumentor once at startup when tracing enabled                                                                          |
| `apps/AI/tests/test_focus_curation.py`                  | Deterministic fallback still green                                                                                                               |
| `apps/AI/tests/test_focus_llm.py`                       | **New** — LLM success, schema fail → reflect → success, reflect exhausted → fallback, candidate constraint                                       |
| `apps/AI/tests/test_change_summary.py`                  | **New** — fact grounding, drop hallucinated bullets, schema reflect                                                                              |
| `apps/AI/tests/test_llm_schema_reflect.py`              | **New** — reflection node unit tests (error message shape, attempt cap, success on 2nd try)                                                      |
| `apps/AI/tests/test_llm_tracing.py`                     | **New** — tracing no-op when disabled; generation recorded when mock Langfuse client injected                                                    |
| `apps/AI/tests/test_drift_regen.py`                     | Stage inference, LLM success, normalize, empty trajectory, summary, reflect before catalog                                                       |
| `apps/AI/tests/test_refine_trajectory_milestones.py`    | Assert `changeSummary` present                                                                                                                   |
| `apps/AI/README.md`                                     | Document contracts + ownership + Langfuse/Vertex env                                                                                             |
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
- Logs (`emit_json` on `bff.drift_regen.done`): `used_llm`, `fallback_reason`, `current_stage_inferred`, `stage_count`, `change_summary_count`, `reflect_attempts`.



### Schema reflection contract (rule-based)

**Pattern to follow:** `apps/AI/app/baseline/anchor_generator.py` (`_MAX_REGENERATE = 2` — append “Fix these validation errors…” and regenerate).

```
complete → extract_json → Pydantic / rule validate
        ↓ fail
append structured errors to messages → complete again  (≤ MAX_SCHEMA_REFLECT)
        ↓ still fail
caller deterministic / catalog fallback  (never 500 for schema)
```

- Shared helper: `complete_with_schema_reflection(messages, parse_and_validate, *, max_reflect=2, temperature=...) -> (value, meta)`.
- `meta`: `{ attempts, reflected: bool, validation_errors: list[str] | None }`.
- Error payload to the agent is **rule-based** (Pydantic `ValidationError` paths + custom rules like “stages non-empty”, “action must map to candidate id”) — not a free-form second LLM critic.
- Call sites for this plan: `trajectory_focus_llm`, `trajectory_change_summary` (payload schema), `trajectory_drift._regen_with_llm` (before catalog fallback). Optional later: refine/milestones LLM paths.
- Timeouts / rate-limits during any attempt → still `503 LLM_UNAVAILABLE` (do not burn reflection budget on provider outages).



### Observability layer contract (Langfuse + Vertex)

**Gap called out in review:** prior plan only expanded batch `emit_json` fields — that is **product telemetry for overnight callers**, not an LLM observability layer.

| Layer | Role |
| ----- | ---- |
| Langfuse | Traces / generations for every `ChatProvider.complete`; metadata: `correlation_id`, route (`curate-focus` / `refine` / `drift-regen`), `reflect_attempt`, `used_llm`, `fallback_reason`; optional numeric scores on fallback / schema-fail |
| Vertex OTEL | When chat provider is Vertex: instrument GenAI/Vertex SDK via OpenInference (`GoogleGenAIInstrumentor` and/or `VertexAIInstrumentor`) so model spans export into the same Langfuse project |
| `emit_json` | Unchanged role: batch-safe product events (`bff.*.done`) for backend overnight jobs |

**Config (env-gated, off by default in tests):**

- `LLM_TRACING_ENABLED=true|false`
- `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL` (or deprecated `LANGFUSE_HOST`)
- No-op when disabled or keys missing (dev/mock must not require Langfuse)

**Bootstrap:** `main.py` / `llm/tracing.py` init once; wrap provider in `factory.get_chat_provider()` so all existing call sites inherit tracing without per-route rewrites.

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



### Task 1b: Rule-based schema reflection node

**Files:**

- Create: `apps/AI/app/services/llm_schema_reflect.py`
- Create: `apps/AI/tests/test_llm_schema_reflect.py`
- Modify: `apps/AI/app/config.py` — `llm_max_schema_reflect: int = 2` (env `LLM_MAX_SCHEMA_REFLECT`)

- [x] **Step 1: Write failing tests**
  - First completion invalid JSON/schema → second completion valid → return value; `meta.reflected=True`, `meta.attempts==2`
  - All attempts invalid → raise `SchemaReflectionExhausted` (or return `None` + errors — pick one API and stick to it) with last errors; caller owns fallback
  - Timeout/`LLM_UNAVAILABLE` on any attempt → re-raise immediately (no further reflect)
  - Error message to agent lists Pydantic field paths (rule-based), not free prose from a critic LLM
- [x] **Step 2: Run — expect FAIL**
- [x] **Step 3: Implement** `async def complete_with_schema_reflection(...)`
  - Mirror `baseline/anchor_generator.py` loop: system+user → complete → `parse_and_validate(text) -> (ok, value, errors)` → on fail append user turn `"Fix these validation errors and regenerate:\n- ..."` → retry ≤ `max_reflect`
  - Emit `emit_json` events: `llm.schema_reflect.attempt`, `llm.schema_reflect.exhausted`
- [x] **Step 4: Run — expect PASS**
- [ ] **Step 5: Commit** (awaiting explicit user request)

```bash
git commit -m "feat(ai): add rule-based LLM schema reflection before hard fallback"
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
  - First LLM response fails ChangeSummary schema → reflection succeeds on 2nd attempt
  - Reflection exhausted → template lines from facts (deterministic phrasing), still valid schema
- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement** `async def summarize_trajectory_changes(...)`
  - Inputs: before, after, trigger (`refine` | `drift`), optional `refinement_request` / `drift_context`, profile
  - Steps: extract facts → if none: return empty → else `complete_with_schema_reflection` → filter by `factIds` ⊆ fact set → cap 5
  - Deterministic template fallback only after reflection exhausted: `f"{category}: {payload_human}"` per fact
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
  - LLM invents stage not in candidates → rejected; reflection gets rule errors; if still bad → fallback fills
  - Schema-invalid first response → valid second response via reflection → `focusSource=llm`
  - Reflection exhausted / LLM unavailable → deterministic fallback; `focusSource=deterministic_fallback`
  - Pace fields (`estCompletionMonths`, `sessionsCount`) appear in prompt text (unit test on prompt builder)
- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement LLM curation**
  - Build top-12 candidates via existing scorer (extend scorer to use `estCompletionMonths` urgency + `sessionsCount` engagement boost — small deterministic improvement even for fallback)
  - Prompt: pick exactly 3; rewrite action text ≤200 chars; must reference candidate stageNumber/stageName
  - Use `complete_with_schema_reflection` for parse + candidate-constraint validation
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



### Task 6: Drift — stage inference + empty trajectory + batch logs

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
  - Expand `bff.drift_regen.done` logs (`used_llm`, `fallback_reason`, `current_stage_inferred`, `stage_count`, `change_summary_count`, `reflect_attempts`)
- [ ] **Step 4: Run — expect PASS**
- [ ] **Step 5: Commit**

```bash
git commit -m "fix(ai): drift-regen stage inference, empty check, batch logs"
```

---



### Task 7: Drift — LLM path normalize/enrich parity + changeSummary + reflection

**Files:**

- Modify: `apps/AI/app/services/trajectory_drift.py`
- Modify: `apps/AI/app/services/trajectory_milestone_fallback.py` (export normalize/enrich helpers if private)
- Modify: `apps/AI/tests/test_drift_regen.py`

- [ ] **Step 1: Write failing tests**
  - Mock LLM success returns sparse stages → after path has enriched fields / default detailsCache keys
  - First LLM JSON schema-invalid → reflection succeeds → `used_llm=true`, `reflect_attempts>=2`
  - Reflection exhausted / still malformed → catalog fallback (`fallback_reason` set)
  - Timeout → 503 `LLM_UNAVAILABLE`
  - Response includes `changeSummary` (may be empty if no structural delta vs current)
- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement**
  - On LLM path: `complete_with_schema_reflection` → `_normalize_llm_payload` → `enrich_milestones_payload` → merge progress → LLM focus → `summarize_trajectory_changes`
  - Merge `detailsCache` base from current trajectory then patch (preserve skillGaps/yearByYear when LLM omits)
  - Strengthen system prompt with catalog snippet (load by `catalogTrajectoryId`) when available
- [ ] **Step 4: Run — expect PASS**
- [ ] **Step 5: Commit**

```bash
git commit -m "feat(ai): drift LLM normalize/enrich parity, reflection, and changeSummary"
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



### Task 8b: Langfuse + Vertex observability layer

**Files:**

- Create: `apps/AI/app/llm/tracing.py`
- Modify: `apps/AI/app/llm/factory.py`
- Modify: `apps/AI/app/observability.py` (optional thin helpers)
- Modify: `apps/AI/app/config.py`
- Modify: `apps/AI/app/main.py` (instrumentor bootstrap)
- Modify: `apps/AI/requirements.txt` / pyproject (add `langfuse`, `openinference-instrumentation-google-genai` and/or `openinference-instrumentation-vertexai` as needed)
- Create: `apps/AI/tests/test_llm_tracing.py`

- [x] **Step 1: Write failing tests**
  - `LLM_TRACING_ENABLED=false` or missing Langfuse keys → `complete` works; no client init / no network
  - With fake/injected Langfuse client: one `complete` creates a generation observation with model + input/output metadata
  - Reflection retry appears as nested generations or same trace with `reflect_attempt` metadata
  - Fallback path scores/tags observation (`fallback_reason` when provided by caller helpers)
- [x] **Step 2: Run — expect FAIL**
- [x] **Step 3: Implement**
  - Env: `LLM_TRACING_ENABLED`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL`
  - Wrap `ChatProvider.complete` (decorator or wrapper class) so all providers (Vertex / vLLM / mock) get Langfuse generations when enabled
  - When Vertex chat provider active and tracing enabled: call `GoogleGenAIInstrumentor().instrument()` and/or `VertexAIInstrumentor().instrument()` once at startup (idempotent)
  - Attach `correlation_id_var` as Langfuse session/trace metadata
  - Never block request path on Langfuse flush failures (log warning via `emit_json`)
- [x] **Step 4: Run — expect PASS**
- [ ] **Step 5: Commit** (awaiting explicit user request)

```bash
git commit -m "feat(ai): add Langfuse and Vertex OTEL LLM observability layer"
```

---



### Task 9: Docs + inventory

**Files:**

- Modify: `apps/AI/README.md` (scoped-recalc / drift / curate-focus / refine / reflection / tracing sections)
- Modify: `docs/ai-capabilities-inventory.md`

- [ ] **Step 1: Document** new response fields, AI ownership of `changeSummary`/`significant`, monthly dual-write, reflection-then-fallback rules, batch caller expectations (retry 503; treat catalog fallback as success), Langfuse/Vertex env vars.
- [ ] **Step 2: Update inventory** — mark LYFTR-47 AI items implemented / partial; note backend wiring still required for overnight drift + persist summary.
- [ ] **Step 3: Commit**

```bash
git commit -m "docs(ai): LYFTR-47 Adaptive Roadmap AI contracts and inventory"
```

---



### Task 10: Full AI regression gate

- [ ] **Step 1: Run full AI test suite**

```bash
cd apps/AI && python -m pytest tests/test_focus_curation.py tests/test_focus_llm.py tests/test_change_facts.py tests/test_change_summary.py tests/test_llm_schema_reflect.py tests/test_llm_tracing.py tests/test_drift_regen.py tests/test_refine_trajectory_milestones.py tests/test_scoped_recalc.py tests/test_internal_trajectory_routes.py -v
```

Expected: all PASS

- [ ] **Step 2: Manual smoke (optional)** — with `LLM_CHAT_PROVIDER=mock`, hit curate-focus / refine / drift-regen via existing internal key; confirm schema. With tracing keys set in staging, confirm Langfuse receives a generation for one drift-regen.

- [ ] **Step 3: Final commit if any fixups**

---



## Acceptance criteria (AI)


| #   | Criterion                                                          | How to verify                            |
| --- | ------------------------------------------------------------------ | ---------------------------------------- |
| A1  | Exactly 3 monthly focus actions from LLM when provider available   | `test_focus_llm` + curate-focus response |
| A2  | Deterministic fallback only after reflection exhausted / outage    | `focusSource=deterministic_fallback` + reflect tests |
| A3  | Focus uses stage + time remaining + pace signals in prompt/scoring | Prompt unit test + scorer tests          |
| A4  | Refine returns grounded `changeSummary`                            | Refine test with fact filter             |
| A5  | Drift-regen returns `changeSummary` + correct stage focus          | Drift tests                              |
| A6  | Empty trajectory → 422                                             | Drift test                               |
| A7  | LLM drift path normalized/enriched                                 | Drift LLM success test                   |
| A8  | Hallucinated summary bullets dropped                               | `test_change_summary`                    |
| A9  | Schema validation failure triggers rule-based reflection to agent  | `test_llm_schema_reflect` + focus/drift reflect cases |
| A10 | Langfuse generations emitted when tracing enabled; no-op when off  | `test_llm_tracing`                       |
| A11 | Vertex path instrumented when tracing + Vertex provider            | Startup instrumentor + staging smoke     |
| A12 | README + inventory updated (incl. reflection + Langfuse env)       | Doc review                               |


---



## Suggested implementation order

1. Schemas (Task 1)
2. Schema reflection helper (Task 1b) — **do before LLM call sites**
3. Change facts + summarizer with reflection (Tasks 2–3)
4. Wire refine (Task 4)
5. Focus LLM with reflection (Task 5)
6. Drift harden + reflection (Tasks 6–7)
7. Pace plumbing (Task 8)
8. Langfuse + Vertex observability (Task 8b)
9. Docs + regression (Tasks 9–10)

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
- Existing AI: `trajectory_focus_curation.py`, `trajectory_drift.py`, `trajectory_scoped_recalc.py`, `trajectory_refinement.py`, `baseline/anchor_generator.py` (reflection pattern)  
- Observability today: `apps/AI/app/observability.py` (`emit_json` only — not LLM tracing)  
- Research: JSONSchemaBench (2501.10868), Schema RL (2502.18878), SCRPO (2512.05387), Attribute-then-generate (2403.17104), CausalX (2503.08051), Pxplore (2510.13215), COREC (2511.17913), STRUM-LLM (2403.19710)  
- Langfuse: Python SDK + Vertex/GenAI OpenInference instrumentors (https://langfuse.com/docs)

