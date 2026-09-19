# Trajectory matching — live acceptance, all six scenarios

**Branch:** `ai-hotfix`
**Date:** 2026-09-20
**Providers:** real. Vertex `gemini-3.8-flash` (`GOOGLE_CLOUD_LOCATION=global`), Vertex
`text-embedding-004`, Exa web search, reflexion on.
**Scope of the branch:** `apps/AI/`, `infra/sql/`, `docs/`, `CLAUDE.md`. **`apps/frontend`,
`apps/backend` and `libs` are unchanged — 0 files.**

---

## 1. How this run was set up

Test suite first, then scenarios, as requested.

| | |
|---|---|
| Test suite | **6 failed / 992 passed** / 42 skipped / 1 xfailed — the same 6 failures that pre-date this branch |
| Database | local `pgvector/pgvector:pg16`, `localhost:55432/lyftrr`, migrations 002–020 applied |
| Catalog | **9 curated rows.** All previously generated `traj_gen_*` rows purged before the run |
| Realism cache | **cleared** (`aspiration_realism_verdict`) |
| Adjudication cache | **cleared** (`role_resolution_adjudication`) |
| Redis | not running locally — the grounding cache took its fail-soft path throughout, logging `grounding.cache_read_failed` / `cache_write_failed` at WARNING and continuing |

The three purges matter. A populated realism cache replays a verdict by shape and never reaches
the model, so a before/after against it measures the cache rather than the change — that nearly
produced a false "no effect" reading earlier in this work. And leftover generated rows are
retrieved by *unrelated* queries: a Registered Nurse → Investment Banker row was surfacing at 46.2 %
for a **marketing** search before the purge.

---

## 2. Results — what a Riser would see

Every scenario was run **three times**. All six produced identical cards, scores, best-match badges
and reality checks on all three runs.

**On what that consistency does and does not prove:** run 1 is cold — the caches were cleared
immediately before it. Runs 2 and 3 are warm: the realism verdict is served from
`aspiration_realism_verdict` keyed by shape, and any catalogue row generated during run 1 persists.
So runs 2–3 being identical proves **the caches work and a verdict is stable across page loads**,
which is what they exist for. It does not prove the model is deterministic.

### S1 · Marketing Analyst → Marketing Manager, 2 years — **PASS** · stable 3/3

```
 70%  Marketing Analyst to Marketing Manager   [BEST]   1-2 years · medium · tier=exact
 47%  Marketing Analyst to Head of Marketing            3-4 years · medium · tier=one_level_above
      no reality check
```

The originally reported bug. The right path leads, correctly labelled `exact`, and the ask is judged
realistic so nothing interrupts. The reported screenshot — three cards at 67 %, two of them
identical CMO rows — does not reproduce.

**Blemish, not a failure:** the Head of Marketing card reads *"Transition from a finance team
leadership role to an executive marketing position."* That is the row's own stored `subtitle`,
printed verbatim — a content defect in the catalogue row, not a matching failure.

### S2 · Marketing Analyst → Chief Marketing Officer, 2 years — **PASS** · stable 3/3

```
 19%  Marketing Analyst to Chief Marketing Officer  [BEST]  8-12 years · tier=two_or_more_levels_above
 19%  Marketing Analyst to Chief Marketing Officer          4-7 years · tier=two_or_more_levels_above

 REALITY CHECK — "Your goal is ambitious, here is what the data says"
   nearest step : Marketing Manager  (resolved=True)
   suggested    : Marketing Manager in 2-3 years
   typical      : 8-12 years    realism score 30, decided by LLM
   RE-TARGETED  effective target = Marketing Manager
```

The nearer goal is a role the product can build a plan for, and it is described as taking less time
than the goal it steps toward.

**Remaining blemish:** the two CMO rows card with identical titles and identical scores, differing
only by timeline. Cosmetic — the Riser is behind the modal, acting on the nearer goal.

### S3 · Junior Software Engineer → Chief Technology Officer, 2 years — **PASS** · stable 3/3

```
 50%  Senior Software Engineer to Engineering Manager  [BEST]  2-4 years · tier=exact
 12%  Junior Software Engineer to Chief Technology Officer     8-12 years · tier=two_or_more_levels_above

 REALITY CHECK — nearest step Engineering Manager (resolved=True), suggested in 3-5 years
   typical for the stated goal: 9-14 years · realism score 28 · decided by LLM
   RE-TARGETED  effective target = Engineering Manager
```

The card title names the row's **real** start ("Senior Software Engineer"), which is what makes the
50 % legible: the score penalises a path beginning above where this Riser is, and the title used to
conceal exactly that.

### S4 · Sustainability Reporting Analyst → ESG Programme Manager, 3 years — **PASS** · stable 3/3

```
 81%  Sustainability Reporting Analyst to ESG Programme Manager  [BEST]  2-3 years · tier=exact
      no reality check
```

Neither role is in the taxonomy. The row is generated for the request, the ask is correctly judged
realistic, and no reality check fires.

### S5 · Registered Nurse → Investment Banker, 2 years — **PARTIAL** · stable 3/3

```
 81%  Registered Nurse to Investment Banking Associate (Healthcare)  [BEST]  tier=exact

 REALITY CHECK — "Your goal is ambitious, here is what the data says"
   nearest step : Healthcare Financial Analyst  (resolved=False)
   suggested    : Healthcare Financial Analyst in 1-2 years
   typical      : 3-4 years   realism score 30, decided by LLM
   NOT re-targeted
```

**What works — the headline fix of the realism work.** This is the case the deterministic scorer
got backwards: two roles the taxonomy cannot place scored ~42 and **never fired a reality check at
all**, because `level_distance = 0` hit a branch returning 90 on the leg meant to catch overreach.
It now fires, judged by the LLM, at score 30.

**What does not.** The suggested nearer step resolves to no taxonomy level, so the re-target declines
— correctly, since adopting an unresolvable target is how an endless Reality Check loop happened
before. The Riser is told the goal is unrealistic and handed a suggestion the product cannot plan.

**And the card contradicts the modal.** An 81 % `exact` best match sits behind a reality check saying
the goal is unrealistic. This is structural: the row is **generated for this request**, so it matches
it almost perfectly. `matchScorePct` answers *"does this card match what you asked for"* — never
*"is what you asked for sensible"*. Closed by decision — see §7.

Note this row is regenerated on every cold run, so its title and score move between cold runs by
construction. Its verdict does not.

### S6 · Software Engineer → Product Manager, 3 years — **PASS** · stable 3/3

```
 73%  Software Engineer to Product Manager  [BEST]  1-3 years · high · tier=exact
      no reality check
```

A cross-track (HORIZONTAL) move, correctly scored and judged realistic. **This is the only scenario
that exercises role adjudication**, and both of its legs escalated:

```
product manager    -> product_management.pm    confidence=high    vertex/gemini-3.8-flash
software engineer  -> product_ic_eng.sde_2     confidence=medium  vertex/gemini-3.8-flash
```

---

## 3. Scorecard

| | scenario | verdict | consistency |
|---|---|---|---|
| S1 | Marketing Analyst → Marketing Manager | **PASS** | 3/3 identical |
| S2 | Marketing Analyst → CMO | **PASS** | 3/3 identical |
| S3 | Junior SWE → CTO | **PASS** | 3/3 identical |
| S4 | Sustainability Analyst → ESG PM | **PASS** | 3/3 identical |
| S5 | Registered Nurse → Investment Banker | **PARTIAL** | 3/3 identical |
| S6 | Software Engineer → Product Manager | **PASS** | 3/3 identical |

---

## 4. Evidence the underlying fixes hold

**Role resolution no longer invents an answer.** Rows generated during these runs carry real level
ids where the role resolves and **NULL** where it does not — the nurse and ESG paths resolve to
nothing. Before the discrimination guard, the ESG row was stamped
`target_level_id = engineering_management.em` and the nurse row
`start_level_id = engineering_management.em`: a nurse and an ESG manager both filed under
Engineering Manager, because years-of-experience alone was ranking levels when no skill matched.

**Every nearer step is shorter than the goal it steps toward:**

```
CMO                nearer 24-36 months   vs   typical  96-144
CTO                nearer 36-60 months   vs   typical 108-168
Investment Banker  nearer 12-24 months   vs   typical  36-54
```

Previously each carried the aspiration's own horizon — "Engineering Manager, 10–15 years"
offered as a *near-term* step.

---

## 5. What these runs do NOT cover

**The `isBestMatch` sort is unexercised.** Cards are now badged by score rather than by append
position, but in all six scenarios the highest-scoring card is already first, so nothing stresses the
change. The case it exists for — a generated card scoring *below* a catalogue row — needs a
catalogue richer than the nine curated rows this harness runs against. Covered by a unit test only.

**Only S6 reaches the adjudicator.** The other five resolve unambiguously, so the gate correctly
never escalates — right behaviour (~89 % of titles should not escalate), but it means five of six
scenarios are a regression check rather than a test of that feature.
`scripts/probes/probe_adjudication_live.py` exercises it directly.

---

## 6. Open items

1. **Unresolvable nearer steps cannot carry a re-target** (S5). The verdict is right; the
   recommendation is not actionable without taxonomy reach.
2. **Catalogue `subtitle` text is wrong on some rows** (S1). A content problem in the data, not in
   matching. Worth auditing production rows.
3. **Duplicate CMO cards** (S2) — identical title and score, differing only by timeline.
4. Adjudication fires on roughly **11 %** of titles (14 of 128 frozen eval cases). A cold
   adjudication measures **~8.3 s**; the timeout is 30 s against a **175 s** worker budget, and
   repeats are served from cache.

---

## 7. Decisions taken

**Adjudication ships ON** (`role_resolution_adjudicate_enabled=true`), to be judged on evidence
rather than argument. It agreed with the deterministic answer in all four live cases, so its value
is currently unproven while its cost is real. Every escalation logs the comparison, so production
answers the question directly:

```
jsonPayload.event="taxonomy.adjudicated"          # chose / deterministic / agreed / reason
jsonPayload.event="taxonomy.adjudicate.floored"   # reason: timeout | exception | no_provider | unknown_level_id
```

If `agreed=true` on effectively every escalation, the hop is buying nothing and one env var turns
it off — on **both** `lyftrr-ai` and `lyftrr-ai-celery`. A rising `floored` rate with
`reason="timeout"` means the 30 s bound needs revisiting, not that the feature is broken.

## 8. Deploy notes

Migrations **016–020** must run via `lyftrr-ai-migrate` before the AI service deploys.
`docker-entrypoint.sh` now discovers migrations by numeric prefix rather than applying a hardcoded
list — the list had silently swallowed four migrations and then broke the script outright.

Both new feature flags default to on: `grounding_cache_enabled`,
`role_resolution_adjudicate_enabled`. To ship either dark, set it on **both** `lyftrr-ai` and
`lyftrr-ai-celery` — setting one and forgetting the other has broken the AI path before.
