# Live probes

Diagnostic scripts that run the **production code path** against the local
database with **real providers**. They are how the trajectory work has been
verified all along; they were previously loose files in a session-scoped temp
directory and have been moved here so they survive the session that wrote them.

These are not tests. They make real, billed Vertex and Exa calls, they print
rather than assert, and nothing in CI runs them. Use them to answer "what does
a Riser actually see", which a mocked unit test cannot.

## Running

```powershell
cd C:\Dev\Lyftrr\apps\AI
$python = "<interpreter>"     # ./scripts/dev-test.ps1 prints the one it resolves
& $python scripts/probes/probe_marketing_match.py
```

Requires the local Postgres (`infra-postgres-1`, `localhost:55432/lyftrr`),
seeded, and `apps/AI/.env` pointing `DATABASE_URL` at it.

| Probe | Answers |
|---|---|
| `probe_marketing_match.py` | The originally reported bug: Marketing Analyst → Marketing Manager. Prints surviving candidates with scores and the rejected near-misses. |
| `probe_s3_realism.py` | Junior SWE → CTO in 2 years: does the reality check fire, what nearer goal is offered, and what cards are carded. |
| `probe_nurse_resolution.py` | Why a title resolves the way it does — the full skills ranking with the matched skills per level. |
| `probe_ambiguity.py` | Which titles the deterministic resolver decides on a small margin, i.e. the adjudication candidates. |
| `probe_fit_inversion.py` | Whether the fit leg responds to stated preference rather than seniority. |

## A trap worth knowing

`aspiration_realism_verdict` (migration 018) caches realism verdicts by
`(current, target, timeline_band, prompt_version)`. A repeat run of the same
shape is served from that cache and never reaches the LLM or the grounding
path — so a naive before/after measurement reads "no change" for the wrong
reason. Delete the row for the shape under test between runs:

```sql
DELETE FROM aspiration_realism_verdict WHERE normalized_target_title = '<target>';
```
