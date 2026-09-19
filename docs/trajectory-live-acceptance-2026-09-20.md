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
| Test suite | **6 failed / 985 passed** / 42 skipped / 1 xfailed — the same 6 failures that pre-date this branch |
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

### S1 · Marketing Analyst → Marketing Manager, 2 years — **PASS**

*The originally reported bug.*

```
 70%  Marketing Analyst to Marketing Manager   [BEST]   1-2 years · medium · tier=exact
 47%  Marketing Analyst to Head of Marketing            3-4 years · medium · tier=one_level_above
      no reality check
```

The right path is first, correctly labelled `exact`, and the ask is judged realistic so no reality
check interrupts. The reported screenshot — three cards at 67 %, two of them identical CMO rows —
does not reproduce.

**Blemish, not a failure:** the Head of Marketing card reads *"Transition from a finance team
leadership role to an executive marketing position."* That is the row's own stored `subtitle`,
copied verbatim. It is a **content defect in the catalog row**, not a matching failure — the
matcher picked the right row and faithfully printed the wrong sentence on it. The same class of
text appeared in the original screenshot, which means production likely has rows like this too.

### S2 · Marketing Analyst → Chief Marketing Officer, 2 years — **PASS** *(previously FAIL)*

```
 19%  Marketing Analyst to Chief Marketing Officer  [BEST]  8-12 years · tier=two_or_more_levels_above
 19%  Marketing Analyst to Chief Marketing Officer          4-7 years · tier=two_or_more_levels_above

 REALITY CHECK — "Your goal is ambitious, here's what the data says"
   nearest step : 'Marketing Manager'  (resolved=True)
   caption      : 'a more attainable next step from your current level — typically 2-3 years'
   typical      : '8-12 years'    realism score 30, decided by LLM
   RE-TARGETED  effective target = Marketing Manager
```

This is the scenario that failed the previous evaluation, and every part of that failure is gone:

| | before | now |
|---|---|---|
| CMO cards | 62 % each | **19 % each** |
| nearest step | "Marketing Analytics Manager" | **"Marketing Manager"** |
| does it resolve? | **no** — could carry no re-target | **yes** |
| its timeline | **8–12 years** (identical to the goal's) | **2–3 years** |
| re-targeted? | no | **yes** |

The near-term suggestion is now a role the product can actually build a plan for, and it is
described as taking less time than the goal it is a step toward — which the previous version
got backwards.

**Remaining blemish:** the two CMO rows still card with identical titles and identical scores,
differing only by timeline. Cosmetic here, since the Riser is behind the Reality Check modal and
acts on the nearer goal.

### S3 · Junior Software Engineer → Chief Technology Officer, 2 years — **PASS**

```
 50%  Senior Software Engineer to Engineering Manager  [BEST]  2-4 years · tier=exact
 12%  Junior Software Engineer to Chief Technology Officer     8-12 years · tier=two_or_more_levels_above

 REALITY CHECK — nearest step 'Engineering Manager' (resolved=True), typically 3-5 years
   typical for the stated goal: 8-12 years · realism score 28 · decided by LLM
   RE-TARGETED  effective target = Engineering Manager
```

The card title now names the row's **real** start ("Senior Software Engineer"), which is what makes
the 50 % legible: the score is penalising a path that begins above where this Riser is, and the
title used to conceal exactly that.

### S4 · Sustainability Reporting Analyst → ESG Programme Manager, 3 years — **PASS**

```
 81%  Sustainability Reporting Analyst to ESG Programme Manager  [BEST]  2-3 years · tier=exact
      no reality check
```

Neither role is in the taxonomy. The row was generated fresh for this request (the previous one was
purged), the ask is correctly judged realistic, and no reality check fires.

### S5 · Registered Nurse → Investment Banker, 2 years — **PARTIAL**

```
 62%  Registered Nurse to Investment Banking Associate (Healthcare & Life Sciences)  [BEST]
                                                        3-4 years · very_high · tier=exact

 REALITY CHECK — "Your goal is ambitious, here's what the data says"
   nearest step : 'Healthcare Financial Analyst'  (resolved=False)
   caption      : 'a more attainable next step from your current level — typically 1 year'
   typical      : '3-4 years'   realism score 30, decided by LLM
   NOT re-targeted
```

**What works — and it is the headline fix of the realism work.** This is the case the deterministic
scorer got backwards: two roles the taxonomy cannot place scored ~42 and **never fired a reality
check at all**, because `level_distance = 0` hit a branch that returns 90 on the leg meant to catch
overreach. It now fires, judged by the LLM, at score 30.

**What does not.** The suggested nearer step does not resolve to a taxonomy level, so the re-target
declines — correctly, since adopting an unresolvable target is how an endless Reality Check loop
happened before. The Riser is told their goal is unrealistic and given a suggestion the product
cannot turn into a plan.

**And the card contradicts the modal.** A 62 % `exact` best match sits behind a reality check saying
the goal is unrealistic. This is structural: the row was **generated for this request**, so it
matches the request almost perfectly. `matchScorePct` answers *"does this card match what you
asked for"* — never *"is what you asked for sensible"*. The two numbers measure different things and
only one is on the card.

### S6 · Software Engineer → Product Manager, 3 years — **PASS**

```
 73%  Software Engineer to Product Manager  [BEST]  1-3 years · high · tier=exact
      no reality check
```

A cross-track (HORIZONTAL) move, correctly scored and judged realistic.

**This scenario exercised role adjudication live**, the only one that did:

```
product manager   -> product_management.pm    confidence=high    vertex/gemini-3.8-flash
software engineer -> product_ic_eng.sde_2     confidence=medium  vertex/gemini-3.8-flash
```

Both legs were ambiguous enough to escalate, the model picked from the shortlist, and both verdicts
were cached with the model that produced them.

---

## 3. Scorecard

| | scenario | verdict |
|---|---|---|
| S1 | Marketing Analyst → Marketing Manager | **PASS** |
| S2 | Marketing Analyst → CMO | **PASS** *(was FAIL)* |
| S3 | Junior SWE → CTO | **PASS** |
| S4 | Sustainability Analyst → ESG PM | **PASS** |
| S5 | Registered Nurse → Investment Banker | **PARTIAL** |
| S6 | Software Engineer → Product Manager | **PASS** |

---

## 4. Evidence the underlying fixes hold

**Role resolution no longer invents an answer.** The rows generated during this run:

```
traj_gen_abe6f55e  Junior SWE -> CTO        start=product_ic_eng.sde_1  target=engineering_management.cto
traj_gen_83f3501f  Sustainability -> ESG    start=NULL                  target=NULL
traj_gen_d7ed0d01  Registered Nurse -> IB   start=NULL                  target=NULL
```

Before the discrimination guard, the ESG row was stamped `target_level_id = engineering_management.em`
and the nurse row `start_level_id = engineering_management.em`. A nurse and an ESG manager were both
filed under Engineering Manager, because years-of-experience alone was ranking levels when no skill
actually matched. They now resolve to **nothing**, which is the correct answer and a state the
pipeline handles.

**Every nearer step is shorter than the goal it steps toward** — the D2 fix, across all three cases
where the reality check fired:

```
marketing analyst -> CMO        nearer 24-36 months   vs   typical 96-144
junior swe -> CTO               nearer 36-60 months   vs   typical 96-144
registered nurse -> banker      nearer 12-18 months   vs   typical 36-54
```

Previously each of these carried the aspiration's own horizon — "Engineering Manager, 10–15 years"
offered as a *near-term* step.

---

## 5. Open items

1. ~~**The score and the realism verdict are orthogonal**~~ (S5) — **CLOSED, by decision.**
   A generated row always matches its own request well, so an unrealistic ask can card high. The
   product call is to leave it: once the reality check fires, the goal is settled as unrealistic
   and the Riser is steered to the nearer goal, so the card's score behind that modal does not
   need to re-litigate it. `matchScorePct` keeps its single meaning — how well this card matches
   the stated ask.
2. **Unresolvable nearer steps cannot carry a re-target** (S5). The verdict is right; the
   recommendation is not actionable without taxonomy reach.
3. **Catalog `subtitle` text is wrong on some rows** (S1). A content problem in the data, not in
   matching. Worth auditing production rows for the same.
4. **Duplicate CMO cards** (S2) — identical title and score, differing only by timeline.
5. Adjudication fires on roughly **11 %** of titles (14 of 128 frozen eval cases). A cold
   adjudication measures **~8.3 s**; the timeout is 30 s against a **175 s** worker budget, and
   repeats are served from cache.

## 6. Re-run after the whole-branch review fixes

Everything in sections 1–5 was measured **before** the whole-branch review landed. Eight commits
followed, two of which change card output directly: `isBestMatch` is now awarded by score rather than
by append position, and a fired reality check now carries a `catalogTrajectoryId` forward onto its
suggested near-term target. So the scenarios were re-run with all three caches cleared again.

**Result: no regressions.** Five of six are byte-identical.

| | before the fixes | after |
|---|---|---|
| S1 | 70 % / 47 %, no reality check | identical |
| S2 | 19 % / 19 %, re-targeted to Marketing Manager | identical |
| S3 | 50 % / 12 %, re-targeted to Engineering Manager | identical |
| S4 | 81 %, no reality check | identical |
| S5 | 62 %, *"Investment Banking Associate (Healthcare & Life Sciences)"* | **81 %, *"Investment Banker"*** |
| S6 | 73 %, no reality check | identical |

**S5's change is generation variance, not behaviour.** Its catalogue row does not exist until the
request runs — the purge removes it, so each run mints a fresh one with a different title, a
different document and therefore a different score. Its verdict is unchanged: still unrealistic,
still `resolved=False` on the nearer step, still no re-target. The `catalogTrajectoryId` fix cannot
help there, correctly: there is no trajectory to attach when the suggested role resolves to no
taxonomy level at all.

Both underlying mechanisms confirmed live:

```
adjudication   product manager    -> product_management.pm    high     vertex/gemini-3.8-flash
               software engineer  -> product_ic_eng.sde_2     medium   vertex/gemini-3.8-flash

nearer step shorter than its goal, all three reality checks:
  CMO                24-36 months   vs typical  96-144
  CTO                36-60 months   vs typical 108-168
  Investment Banker  12-24 months   vs typical  36-54
```

**One fix remains unexercised by any live scenario.** `isBestMatch` sorting by score is correct in
all six runs, but none of them stresses it — no scenario produces a generated card scoring *below* a
catalogue row, which is the case the fix exists for. It is covered by a unit test only. Producing a
live case would need a catalogue richer than the nine curated rows this harness runs against.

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
