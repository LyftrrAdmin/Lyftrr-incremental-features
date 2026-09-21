# Aspiration realism — LLM decision, logic as input

**Status:** Spec
**Date:** 2026-09-19
**Branch:** `ai-hotfix`
**Related:** [Matching design](./trajectory-matching-design.md), [Match score](./trajectory-match-score-spec.md)

---

## 1. Problem

The realism check decides whether a Riser's stated goal and timeline are achievable, and if not, what to
aim for instead. Today it is a weighted blend of three heuristics:

```
score = 0.45 × timeline_score      stated months vs typical duration
      + 0.35 × pace_score          levels per year vs max_levels_per_year
      + 0.20 × domain_score        cross-track moves need a minimum number of years
      −        30                  if the target role did not resolve

requiresRealityCheck  when score < 40
```

### 1.1 The dimensions are right; the numbers are invented

Timeline fit, advancement pace and domain-switch difficulty are the correct things to weigh. But every
value that turns them into a decision was chosen by hand and has never been calibrated against outcome
data:

```
0.45 / 0.35 / 0.20                weights
< 40                              trigger threshold
24                                _MONTHS_PER_LEVEL_ESTIMATE
1.0                               aspiration_realism_max_levels_per_year
3.0                               aspiration_realism_domain_switch_min_years
95 / 85 / 70 / 45 / 25 / 12 / 5   timeline score bands
90 / 65 / 95 / 70 / 40 / 18 / 5   pace score bands
100 / 80 / 45 / 15                domain score bands
30                                resolution penalty
120–180                           flat months for a title matching _SENIOR_LEADERSHIP_TITLE_RE
6 / 3 / 0                         level_distance when roles do not resolve
```

Worked live for `Junior Software Engineer → Chief Technology Officer, 2 years` before the taxonomy was
extended: `0.45×12 + 0.35×18 + 0.20×100 − 30 = 1.7`, reported as a score of 2. Arithmetic on guesses,
presented as a measurement.

### 1.2 Unresolvable inputs are replaced by constants, and one points the wrong way

```
both roles resolved   →  seniority gap        ← a real measurement
target unresolved     →  6                    ← guess
start unresolved      →  3                    ← guess
both unresolved       →  0                    ← "no distance to travel"
```

`level_distance = 0` hits the `level_distance <= 0` branch of `pace_score`, which returns **90**. Two
entirely unknown roles therefore score well on the leg meant to catch overreach: roughly 46 after the
resolution penalty, which is **above the 40 trigger**. An unrealistic goal between two roles the
taxonomy cannot place never fires a reality check at all.

### 1.3 Deterministic coverage is small, and already LLM-derived

The live taxonomy holds **17 curated levels, 122 aliases, 7 tracks** — engineering, product, program,
analytics, IT services, plus a seeded marketing fixture. No finance, legal, HR, sales, operations,
design, healthcare, education or manufacturing. For most real inputs at least one leg does not resolve.

More importantly, the "deterministic" path is **already an LLM judgement in a table**. When a title does
not resolve, `role_synthesis` calls an LLM to mint a level, and that level's seniority comes from
`ordinal_hint` — the model's guess. So for every non-curated role, the seniority feeding this arithmetic
is an LLM opinion. And it is a *worse* use of the model than deciding directly: synthesis judges a role
in isolation, knowing nothing about the transition, the timeline or the person, and the result is then
treated as measurement.

Synthesised levels are also excluded from the fuzzy tier and from skills ranking
(`loader.py:144-146`, `role_resolution.py:202-203`), reachable only by exact alias — so the taxonomy
grows without its *reach* growing.

The choice is therefore not deterministic versus LLM. It is **an LLM answering the wrong question once
at synthesis time** versus **an LLM answering the actual question, grounded, at decision time**.

---

## 2. Design

**The LLM decides. The existing logic supplies inputs.**

### 2.1 Pass raw measurements, never scored ones

Give the model the facts, not the graded facts. `pace_score = 18` already has the arbitrary bands baked
in; forwarding it would keep the guesses in the loop while adding a model call on top.

| Input | Source | When omitted |
|---|---|---|
| current role title, resolved `level_id`, `seniority_rank` | resolution | level/rank omitted if unresolved |
| target role title, resolved `level_id`, `seniority_rank` | resolution | level/rank omitted if unresolved |
| seniority gap, in band units | both ranks known | omitted otherwise — **never substituted** |
| stated timeline in months | profile | omitted if not stated |
| typical duration from a matched catalog row | `total_duration_months_min/max` — **real data** | omitted if no row matched |
| cross-track move | both tracks known | omitted otherwise |
| years of experience | profile | |
| grounding snippets | Exa, on the resolved canonical title | omitted on failure |

An unresolvable input is **absent from the prompt**, not defaulted. That is what removes §1.2.

### 2.2 Output — strict schema

```json
{
  "realistic": true,
  "typical_months_min": 120,
  "typical_months_max": 180,
  "nearer_role": "Engineering Manager",
  "confidence": "high"
}
```

Validated and retried via the existing `llm_schema_reflect` machinery. `nearer_role` is `null` when the
goal is already realistic. No prose in the decision path.

### 2.3 Resolve `nearer_role` back through the taxonomy

If it resolves to a level, the suggestion is solid and can carry a `catalogTrajectoryId`. If it does
not, still offer it but flag it — an unresolvable suggestion that is silently adopted as the new target
is how the endless Reality Check loop happened before (see the `_DOMAIN_GROUPS` incident comment in
`bff_trajectory_catalog.py`).

### 2.4 Cache — part of the design, not an optimisation

Key: `(normalized_current_title, normalized_target_title, timeline_band)`.

Realism sits on the blocking generate-paths path, so an uncached call is latency on every request.
Cached by shape it is one call per novel shape globally. `role_level_synthesis` already establishes this
pattern, keyed on normalized title.

The cache is also what makes the verdict **stable**: without it the same profile could get different
realism answers on different runs, and a Riser refreshing the page could see the goal flip between
realistic and not.

### 2.5 Failure handling

On LLM error, timeout, or schema failure after retries: fall back to **today's deterministic score**.

Not fail-open (shows an unrealistic roadmap as achievable) and not fail-closed (blocks a legitimate
goal). The heuristic is a degraded floor, not an inverted answer.

---

## 3. Acceptance

The three currently-red `aspiration_realism` tests assert specific deterministic outputs
(`realisticNearestStep == "Senior QA"`, `suggestedNearTermTargets` non-empty). Under an LLM decider they
either move to covering the fallback path or need stubbed responses. **"Make the three red tests green"
is therefore no longer the definition of done.**

Acceptance is the live scenarios instead, measured on the seeded harness with real providers:

| # | Criterion |
|---|---|
| R1 | `Junior SWE → CTO in 2 years` is judged unrealistic, with a nearer role that resolves to a taxonomy level |
| R2 | **Two roles the taxonomy cannot place**, with an implausible timeline, are judged unrealistic. This is §1.2 — today it scores ~46 and never fires |
| R3 | A plausible ask (`Marketing Analyst → Marketing Manager, 2 years`) is judged realistic and does **not** trigger a reality check |
| R4 | Repeating a scenario returns the identical verdict — the cache holds |
| R5 | With the LLM forced to fail, the deterministic score still produces a verdict |
| R6 | Suite stays at the 9 pre-existing failures |

R2 is the criterion that justifies the work: it is the case the current logic gets backwards, and no
amount of taxonomy growth fixes it.

---

## 4. Out of scope

- Removing the deterministic scorer. It stays as the failure floor and as an input source.
- Re-tuning the existing constants. They stop being load-bearing; tuning them is wasted effort.
- Extending taxonomy coverage further. Orthogonal, and the point of this change is that realism should
  not depend on it.
