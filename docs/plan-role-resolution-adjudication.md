# Role Resolution Adjudication Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When the deterministic role resolver cannot separate two or three candidate levels, have an LLM
pick from that shortlist instead of letting a 1.76-point margin decide.

**Architecture:** The deterministic tiers (`alias_exact` â†’ `alias_exact_normalized` â†’ `fuzzy_alias` â†’
`skill_overlap` â†’ unresolved) keep deciding. A pure, synchronous gate (Task 1) detects a genuine near-tie
and builds a bounded shortlist; an adjudicator (Task 2) asks the LLM to pick one `level_id` **from that
list or none**; a verdict cache (Task 3) makes it one call per novel ambiguous shape; an async layer
(Task 4) wires it in with the deterministic pick as the failure floor. `resolve_profile_roles` stays
synchronous, pure and offline.

**Tech Stack:** Python 3.12, asyncpg, pydantic v2, pytest + pytest-asyncio, Postgres 16 (raw SQL
migrations in `infra/sql/`), Vertex Gemini via `app/llm/factory.py`.

## Global Constraints

- **Branch:** `ai-hotfix`. Do not merge to `develop` or `main` without explicit instruction.
- **Prerequisite:** `docs/plan-grounding-deduplication.md` should be complete. This plan does not depend
  on its code, but both change provider-call volume and measuring them together confuses the numbers.
- **Scope is `apps/AI/`, `infra/sql/`, `docs/` only.** `apps/frontend`, `apps/backend` and `libs` must
  stay at **zero** changed files. Verify before every commit:
  ```
  git diff --name-only $(git merge-base develop HEAD)..HEAD | grep -E "^(apps/frontend|apps/backend|libs)/" | wc -l
  ```
  Expected output: `0`
- **Working directory for all commands:** `C:\Dev\Lyftrr\apps\AI`
- **Run tests through the starter script** â€” it resolves the interpreter and sets every required
  override:
  ```powershell
  cd C:\Dev\Lyftrr\apps\AI
  ./scripts/dev-test.ps1                              # whole suite, mocked
  ./scripts/dev-test.ps1 tests/test_x.py -v           # args pass through to pytest
  ./scripts/dev-test.ps1 -Live tests/test_x.py        # real providers, real money
  ```
  Why it exists, and why you should not hand-roll the commands:
  - **Providers.** `apps/AI/.env` sets `LLM_CHAT_PROVIDER=vertex` and pytest loads it, so a bare
    `pytest` makes **real billed Vertex calls** and takes ~13 minutes instead of ~25 seconds. Four
    overrides are needed, not three â€” `TRAJECTORY_REFLEXION_ENABLED=false` is separate because
    reflexion calls Exa, which the LLM mock does not intercept.
  - **Interpreter.** There is no venv committed to this repo and `python` on PATH lacks the
    dependencies. The script resolves one in order: `$env:LYFTRR_AI_PYTHON`, then `apps/AI/.venv`,
    then any Claude scratchpad venv on this machine (newest first), then `python`. It fails with
    instructions rather than running against the wrong interpreter. Set `LYFTRR_AI_PYTHON` to pin it.
- **Baseline test state: 6 pre-existing failures** (`test_bff_llm_fallback`,
  `test_bff_path_card_projection` Ã—2, `test_duckduckgo_provider`, `test_focus_curation`,
  `test_milestone_llm_fallback`). Record the exact pass count before you start. Do **not** fix the 6.
- **Next free migration number is `020`.** `infra/sql/` already contains duplicate `008_*`/`010_*`
  prefixes; do not add more collisions.
- **`apps/AI/docker-entrypoint.sh` applies `infra/sql` from a HARDCODED LIST.** Adding a file to that
  directory does nothing unless the script is edited too. This has silently swallowed migrations four
  times. The new migration must be added to that list **in the same commit**.
- **Every new AI setting must be declared on the pydantic `Settings` class** in `apps/AI/app/config.py`.
  `Settings` uses `extra="ignore"`, so an undeclared env key is silently ignored and the feature runs on
  its default.
- **Local Postgres:** docker container `infra-postgres-1`,
  `postgresql://postgres:password@localhost:55432/lyftrr`, already seeded.
- **`resolve_profile_roles` must stay synchronous, pure and offline.** Its module docstring says so and
  much depends on it. The LLM goes in a layer above, never inside it.
- **Do not tune a threshold or weaken a test to make a step pass.** If a measured result contradicts this
  plan, report the contradiction and stop.

---

## File Structure

| File | Responsibility | Task |
|---|---|---|
| `apps/AI/app/services/taxonomy/role_resolution.py` | *pure* gate: build a shortlist and decide whether the deterministic answer is safe. No LLM, no I/O. | 1 |
| `apps/AI/app/config.py` | `role_resolution_adjudicate_enabled`, `_margin`, `_max_candidates` | 1 |
| `apps/AI/app/services/taxonomy/role_adjudicator.py` | *create* â€” prompt, strict schema, shortlist-bounded validation (T2); cache (T3); async entry point and floor (T4) | 2, 3, 4 |
| `apps/AI/tests/test_role_adjudicator.py` | *create* â€” adjudicator unit tests | 2, 3, 4 |
| `infra/sql/020_role_resolution_adjudication.sql` | *create* â€” verdict cache table | 3 |
| `apps/AI/docker-entrypoint.sh` | add `020_...sql` to the hardcoded list | 3 |
| `apps/AI/app/services/bff_trajectory_catalog.py` | await the adjudicated resolver on the trajectory path | 4 |
| `docs/role-resolution-adjudication-results.md` | *create* â€” live acceptance results | 5 |

---

## Task 1: The escalation gate â€” pure, synchronous, no LLM

**Why:** The adjudicator must be reached **only** on a genuine near-tie; on the measured sample that is 2
of 10 titles, and a confident resolution must stay free. Building the gate first with no LLM attached
makes "when do we escalate" testable in isolation and provably inert on unambiguous titles.

Measured, live, against the seeded taxonomy:

```
Group Product Manager  ->  product_management.director     confidence: medium
        36.333  product_management.director
        34.571  product_management.pm            <- 1.76 behind
        33.333  product_management.vp_product    <- 3.00 behind

Product Manager        ->  product_management.pm           confidence: high
        97.714  product_management.pm
        31.571  analytics_ic.analyst             <- 66.14 behind
```

**Files:**
- Modify: `apps/AI/app/services/taxonomy/role_resolution.py`
- Modify: `apps/AI/app/config.py`
- Test: `apps/AI/tests/test_role_resolution.py`

**Interfaces:**
- Produces:
  ```python
  @dataclass(frozen=True)
  class AdjudicationCandidate:
      level_id: str
      canonical_title: str
      track_id: str
      seniority_rank: int | None
      core_skills: tuple[str, ...]
      score: float

  @dataclass(frozen=True)
  class AdjudicationRequest:
      title: str
      candidates: tuple[AdjudicationCandidate, ...]   # best first, 2..max
      deterministic_level_id: str | None
      reason: str   # "near_tie" | "fuzzy_medium" | "cross_track"

  def adjudication_request_for(
      title: str,
      ranked: list[tuple[LevelRecord, float, float]],
      *,
      resolved: ResolvedLevel | None,
  ) -> AdjudicationRequest | None
  ```
  `None` means "the deterministic answer stands; do not call the LLM".
- Task 2 consumes `AdjudicationRequest`; Task 4 consumes `adjudication_request_for`.

- [ ] **Step 1: Add the settings**

In `apps/AI/app/config.py`, immediately after `role_resolution_min_skill_discrimination`:

```python
    # Ambiguous-resolution adjudication. The deterministic tiers keep deciding;
    # the LLM is asked only when they cannot separate the top candidates, and
    # then only to pick from the shortlist they produced.
    role_resolution_adjudicate_enabled: bool = True
    # Raw-score gap below which the top two are treated as indistinguishable.
    # Measured: Group Product Manager separates director from pm by 1.76 with
    # vp_product 3.00 behind, while Product Manager wins by 66.14.
    role_resolution_adjudicate_margin: float = 5.0
    # Cross-track ambiguity gets a WIDER window than within-track. Choosing the
    # wrong track sends the whole page into the wrong professional domain;
    # choosing the wrong rung within the right track is a smaller, recoverable
    # error. 10.0 is not a new number -- it mirrors _CROSS_TRACK_MARGIN_DEFAULT
    # in role_resolution.py, which already prices a cross-track override at
    # about what the function prior grants.
    role_resolution_adjudicate_cross_track_margin: float = 10.0
    role_resolution_adjudicate_max_candidates: int = 5
```

- [ ] **Step 2: Write the failing tests**

Append to `apps/AI/tests/test_role_resolution.py`:

```python
# --- Adjudication gate ---------------------------------------------------
# The LLM must be reached only when the deterministic tiers genuinely cannot
# separate the candidates. Measured on the seeded taxonomy: Group Product
# Manager picks director over pm by 1.76 points with vp_product 3.00 behind,
# while Product Manager wins by 66.14.


def _ranked_for(skills, yoe):
    from app.services.taxonomy.role_resolution import _rank_levels_by_skills

    return _rank_levels_by_skills(
        frozenset(resolve_profile_skill_keys(skills)), years_experience=yoe
    )


def test_a_confident_resolution_does_not_escalate() -> None:
    """Escalating a 66-point win would be pure cost."""
    from app.services.taxonomy.role_resolution import adjudication_request_for

    skills = ("product_management", "stakeholder_mgmt", "analytics_thinking")
    resolved = resolve_role_with_skills("Product Manager", skills, years_experience=6)
    req = adjudication_request_for("Product Manager", _ranked_for(skills, 6), resolved=resolved)
    assert req is None


def test_a_near_tie_escalates() -> None:
    from app.services.taxonomy.role_resolution import adjudication_request_for

    skills = ("product_management", "team_leadership", "strategic_thinking")
    resolved = resolve_role_with_skills("Group Product Manager", skills, years_experience=10)
    req = adjudication_request_for("Group Product Manager", _ranked_for(skills, 10), resolved=resolved)
    assert req is not None
    assert req.reason in ("near_tie", "fuzzy_medium", "cross_track")
    ids = [c.level_id for c in req.candidates]
    assert "product_management.director" in ids
    assert "product_management.pm" in ids


def test_a_distant_cross_track_runner_up_does_not_escalate() -> None:
    """Different track is not by itself ambiguity.

    Product Manager beats analytics_ic.analyst by 66 points. The runner-up
    being in another track says nothing when the gap is that wide, and
    escalating it would put an LLM call on a confidently-resolved title --
    criterion A2.
    """
    from app.services.taxonomy.role_resolution import adjudication_request_for

    skills = ("product_management", "stakeholder_mgmt", "analytics_thinking")
    ranked = _ranked_for(skills, 6)
    assert len(ranked) >= 2
    assert ranked[0][0].track_id != ranked[1][0].track_id, "fixture no longer cross-track"
    assert (ranked[0][1] - ranked[1][1]) > 10.0, "fixture no longer a wide gap"
    resolved = resolve_role_with_skills("Product Manager", skills, years_experience=6)
    assert adjudication_request_for("Product Manager", ranked, resolved=resolved) is None


def test_the_shortlist_is_bounded_and_ordered_best_first() -> None:
    from app.config import get_settings
    from app.services.taxonomy.role_resolution import adjudication_request_for

    skills = ("product_management", "team_leadership", "strategic_thinking")
    resolved = resolve_role_with_skills("Group Product Manager", skills, years_experience=10)
    req = adjudication_request_for("Group Product Manager", _ranked_for(skills, 10), resolved=resolved)
    assert req is not None
    assert 2 <= len(req.candidates) <= get_settings().role_resolution_adjudicate_max_candidates
    scores = [c.score for c in req.candidates]
    assert scores == sorted(scores, reverse=True)


def test_an_empty_ranking_does_not_escalate() -> None:
    """Nothing to adjudicate between. Generation handles unresolved."""
    from app.services.taxonomy.role_resolution import adjudication_request_for

    assert adjudication_request_for("Registered Nurse", [], resolved=None) is None


def test_a_single_candidate_does_not_escalate() -> None:
    """One candidate is not a tie, however low its score."""
    from app.services.taxonomy.role_resolution import adjudication_request_for

    ranked = _ranked_for(("python", "system_design"), 5)[:1]
    assert adjudication_request_for("Engineer", ranked, resolved=None) is None


def test_disabling_the_flag_stops_all_escalation() -> None:
    from app.config import get_settings
    from app.services.taxonomy.role_resolution import adjudication_request_for

    get_settings.cache_clear()
    import os

    os.environ["ROLE_RESOLUTION_ADJUDICATE_ENABLED"] = "false"
    get_settings.cache_clear()
    try:
        skills = ("product_management", "team_leadership", "strategic_thinking")
        resolved = resolve_role_with_skills("Group Product Manager", skills, years_experience=10)
        assert adjudication_request_for(
            "Group Product Manager", _ranked_for(skills, 10), resolved=resolved
        ) is None
    finally:
        os.environ.pop("ROLE_RESOLUTION_ADJUDICATE_ENABLED", None)
        get_settings.cache_clear()
```

- [ ] **Step 3: Run the tests to verify they fail**

```powershell
cd C:\Dev\Lyftrr\apps\AI
$env:LLM_CHAT_PROVIDER="mock"; $env:LLM_EMBEDDING_PROVIDER="mock"; $env:LLM_TRACING_ENABLED="false"
./scripts/dev-test.ps1 tests/test_role_resolution.py -v -p no:randomly -k adjudicat
```

Expected: `ImportError: cannot import name 'adjudication_request_for'`

- [ ] **Step 4: Implement the gate**

In `apps/AI/app/services/taxonomy/role_resolution.py`, add after `_rank_levels_by_skills`:

```python
@dataclass(frozen=True)
class AdjudicationCandidate:
    level_id: str
    canonical_title: str
    track_id: str
    seniority_rank: int | None
    core_skills: Tuple[str, ...]
    score: float


@dataclass(frozen=True)
class AdjudicationRequest:
    """A resolution the deterministic tiers could not settle.

    ``candidates`` is the ONLY permissible answer set. ``deterministic_level_id``
    is carried for the failure floor, and is deliberately NOT shown to the model
    -- telling it which one the tiers preferred would just launder the existing
    guess.
    """

    title: str
    candidates: Tuple[AdjudicationCandidate, ...]
    deterministic_level_id: Optional[str]
    reason: str


def adjudication_request_for(
    title: str,
    ranked: List[Tuple[LevelRecord, float, float]],
    *,
    resolved: Optional[ResolvedLevel],
) -> Optional[AdjudicationRequest]:
    """Escalate only when the tiers genuinely cannot separate the candidates.

    Returns ``None`` when the deterministic answer stands, which must be the
    common case: on the measured sample 8 of 10 titles never reach the LLM.
    """
    cfg = get_settings()
    if not cfg.role_resolution_adjudicate_enabled:
        return None
    if len(ranked) < 2:
        # One candidate is not a tie, and zero is unresolved -- which generation
        # already handles, and which no shortlist can improve.
        return None

    margin = float(cfg.role_resolution_adjudicate_margin)
    cross_margin = float(cfg.role_resolution_adjudicate_cross_track_margin)
    # raw_score (index 1), never ranking_score (index 2): the latter carries the
    # function prior, which would mask a genuine tie.
    top_score, second_score = ranked[0][1], ranked[1][1]
    gap = top_score - second_score
    near_tie = gap < margin
    # Cross-track is a WIDER window, not an unconditional trigger. Without the
    # margin term this fires whenever the runner-up happens to sit in another
    # track however distant -- "Product Manager" wins by 66.14 points over
    # analytics_ic.analyst and would escalate, which criterion A2 forbids.
    cross_track = (ranked[0][0].track_id != ranked[1][0].track_id) and gap < cross_margin
    fuzzy_medium = (
        resolved is not None
        and resolved.method == "fuzzy_alias"
        and resolved.confidence == "medium"
    )
    if not (near_tie or cross_track or fuzzy_medium):
        return None

    # cross_track first: it is the more specific classification, and a
    # cross-track gap under the narrow margin satisfies both predicates.
    reason = "cross_track" if cross_track else ("near_tie" if near_tie else "fuzzy_medium")
    limit = max(2, int(cfg.role_resolution_adjudicate_max_candidates))
    candidates = tuple(
        AdjudicationCandidate(
            level_id=lvl.level_id,
            canonical_title=lvl.canonical_title,
            track_id=lvl.track_id,
            seniority_rank=lvl.seniority_rank,
            core_skills=tuple(
                exp.skill_key
                for exp in (get_level_skill_expectations(lvl.level_id) or ())
                if exp.importance == "core"
            ),
            score=round(float(raw), 3),
        )
        for lvl, raw, _rank in ranked[:limit]
    )
    return AdjudicationRequest(
        title=title.strip(),
        candidates=candidates,
        deterministic_level_id=(resolved.level.level_id if resolved is not None else None),
        reason=reason,
    )
```

Add `from dataclasses import dataclass` and `Optional` to the imports at the top of the file if not
already present (`Optional` is not currently imported; `Dict, Iterable, List, Literal, Mapping, Sequence, Tuple` are).

- [ ] **Step 5: Run the tests to verify they pass**

```powershell
./scripts/dev-test.ps1 tests/test_role_resolution.py -v -p no:randomly -k adjudicat
```

Expected: `6 passed`

- [ ] **Step 6: Prove inertness on the frozen cases**

```powershell
./scripts/dev-test.ps1 tests/test_role_synthesis_isolation.py -q -p no:randomly
```

Expected: PASS. All **128** frozen resolution cases unchanged. Nothing in this task alters resolution
output â€” the gate only *reports* â€” so any failure here means the gate has side effects and must be fixed,
not accommodated.

- [ ] **Step 7: Count how many frozen cases would escalate, and report the number**

Write a throwaway script in the scratchpad that loads the same eval cases
`tests/test_role_synthesis_isolation.py` uses, calls `adjudication_request_for` for each, and counts how
many return non-`None`. Print the count and the first ten titles.

**Report the count.** A margin wide enough to escalate most titles would still pass Step 6 while costing
an LLM call on every request â€” that is the failure this step exists to catch. If more than ~20% of the
128 escalate, stop and report it rather than lowering the margin yourself.

- [ ] **Step 8: Full suite, then commit**

```powershell
$env:TRAJECTORY_REFLEXION_ENABLED="false"
./scripts/dev-test.ps1 -q -p no:randomly
```

Expected: 6 failed, baseline + 6 passed.

```bash
git add apps/AI/app/services/taxonomy/role_resolution.py apps/AI/app/config.py apps/AI/tests/test_role_resolution.py
git commit -m "feat(taxonomy): detect ambiguous role resolutions"
```

---

## Task 2: The adjudicator â€” prompt, strict schema, shortlist-bounded validation

**Why:** The model must pick from the shortlist or decline. A free-text answer would put an arbitrary
string where a `level_id` belongs, which is how the unresolvable-`nearer_role` problem happened in the
realism work.

**Files:**
- Create: `apps/AI/app/services/taxonomy/role_adjudicator.py`
- Create: `apps/AI/tests/test_role_adjudicator.py`

**Interfaces:**
- Consumes: `AdjudicationRequest`, `AdjudicationCandidate` from Task 1.
- Produces:
  ```python
  PROMPT_VERSION: str = "v1"

  class AdjudicationVerdict(BaseModel):
      level_id: Optional[str]
      confidence: str          # low | medium | high
      reason: str              # <= 200 chars, never load-bearing

  def parse_adjudication_verdict(text: str, *, allowed_level_ids: frozenset[str]) -> tuple[bool, AdjudicationVerdict | None, list[str]]

  async def adjudicate(req: AdjudicationRequest) -> AdjudicationVerdict | None
  ```
  `adjudicate` returns `None` when no chat provider is configured. Task 3 adds the cache inside it; Task 4
  adds the failure floor around it.

- [ ] **Step 1: Write the failing tests**

Create `apps/AI/tests/test_role_adjudicator.py`:

```python
"""The adjudicator picks from the shortlist or declines. Nothing else."""

import json

import pytest

from app.services.taxonomy.role_adjudicator import (
    AdjudicationVerdict,
    parse_adjudication_verdict,
)

ALLOWED = frozenset({"product_management.director", "product_management.pm"})


def test_a_level_on_the_shortlist_is_accepted() -> None:
    text = json.dumps(
        {"level_id": "product_management.pm", "confidence": "high", "reason": "first-line scope"}
    )
    ok, verdict, errors = parse_adjudication_verdict(text, allowed_level_ids=ALLOWED)
    assert ok is True
    assert errors == []
    assert verdict is not None
    assert verdict.level_id == "product_management.pm"


def test_a_level_off_the_shortlist_is_rejected() -> None:
    """The shortlist is the only permissible answer set. A model naming
    anything else must be re-prompted, never stored."""
    text = json.dumps(
        {"level_id": "engineering_management.em", "confidence": "high", "reason": "x"}
    )
    ok, verdict, errors = parse_adjudication_verdict(text, allowed_level_ids=ALLOWED)
    assert ok is False
    assert verdict is None
    assert any("level_id" in e for e in errors)


def test_null_is_a_valid_answer() -> None:
    """"None of these fits" returns the leg to unresolved, which the pipeline
    already handles. It is not a failure."""
    text = json.dumps({"level_id": None, "confidence": "low", "reason": "none match"})
    ok, verdict, errors = parse_adjudication_verdict(text, allowed_level_ids=ALLOWED)
    assert ok is True
    assert verdict is not None
    assert verdict.level_id is None


def test_a_blank_level_id_is_read_as_null() -> None:
    text = json.dumps({"level_id": "  ", "confidence": "low", "reason": "r"})
    ok, verdict, _ = parse_adjudication_verdict(text, allowed_level_ids=ALLOWED)
    assert ok is True
    assert verdict is not None
    assert verdict.level_id is None


def test_an_unknown_confidence_is_rejected() -> None:
    text = json.dumps({"level_id": None, "confidence": "certain", "reason": "r"})
    ok, _verdict, errors = parse_adjudication_verdict(text, allowed_level_ids=ALLOWED)
    assert ok is False
    assert errors


def test_malformed_json_is_rejected_with_an_error() -> None:
    ok, verdict, errors = parse_adjudication_verdict("not json", allowed_level_ids=ALLOWED)
    assert ok is False
    assert verdict is None
    assert errors


def test_the_reason_is_truncated() -> None:
    text = json.dumps({"level_id": None, "confidence": "low", "reason": "x" * 500})
    ok, verdict, _ = parse_adjudication_verdict(text, allowed_level_ids=ALLOWED)
    assert ok is True
    assert verdict is not None
    assert len(verdict.reason) <= 200


@pytest.mark.asyncio
async def test_no_chat_provider_returns_none(monkeypatch) -> None:
    """The caller floors to the deterministic pick; this must not raise."""
    from app.services.taxonomy import role_adjudicator as ra
    from app.services.taxonomy.role_resolution import (
        AdjudicationCandidate,
        AdjudicationRequest,
    )

    monkeypatch.setattr(ra, "get_chat_provider", lambda: None)
    req = AdjudicationRequest(
        title="Group Product Manager",
        candidates=(
            AdjudicationCandidate("product_management.director", "Director", "product_management", 6, (), 36.3),
            AdjudicationCandidate("product_management.pm", "Product Manager", "product_management", 4, (), 34.6),
        ),
        deterministic_level_id="product_management.director",
        reason="near_tie",
    )
    assert await ra.adjudicate(req) is None
```

- [ ] **Step 2: Run the tests to verify they fail**

```powershell
./scripts/dev-test.ps1 tests/test_role_adjudicator.py -v -p no:randomly
```

Expected: `ModuleNotFoundError: No module named 'app.services.taxonomy.role_adjudicator'`

- [ ] **Step 3: Implement**

Create `apps/AI/app/services/taxonomy/role_adjudicator.py`:

```python
"""Pick among candidate levels the deterministic tiers could not separate.

Reached only via ``role_resolution.adjudication_request_for``, which returns
``None`` for anything the tiers settled confidently -- 8 of 10 titles on the
measured sample. The model may answer ONLY with a level_id from the supplied
shortlist, or null. A free-text answer would put an arbitrary string where a
level_id belongs, which is exactly how an unresolvable ``nearer_role`` reached
the Reality Check modal in the realism work.

The shortlist deliberately does NOT say which candidate the deterministic tiers
preferred. Showing it would launder the existing guess rather than test it.
"""

from __future__ import annotations

import json
import logging
from typing import List, Optional, Tuple

from pydantic import BaseModel, ConfigDict, ValidationError, field_validator

from ...llm.factory import get_chat_provider
from ...observability import emit_json
from ..json_extract import extract_json_object
from ..llm_schema_reflect import (
    SchemaReflectionExhausted,
    complete_with_schema_reflection,
    format_validation_errors,
)
from .role_resolution import AdjudicationRequest

log = logging.getLogger("app.taxonomy.role_adjudicator")

#: Part of the cache key (Task 3), so a prompt change invalidates by
#: construction rather than by a manual purge.
PROMPT_VERSION = "v1"

MAX_REASON_CHARS = 200

_SYSTEM = """You map a job title to one role level from a fixed list.

You are given a person's title, their skills and experience, and 2-5 CANDIDATE LEVELS that an automated
resolver could not tell apart. Decide which candidate best describes the work this person actually does.

Return ONLY this JSON object and nothing else:
{"level_id": "<one of the candidate level_id values>" or null,
 "confidence": "low"|"medium"|"high",
 "reason": "<one short sentence>"}

Rules:
- "level_id" MUST be one of the candidate level_id values, copied exactly. Do not invent a level_id, do
  not return a job title, and do not return a level that is not on the list.
- "level_id" must be null when none of the candidates genuinely describes this person. Null is a real
  answer, not a failure -- a wrong level is worse than no level, because everything downstream is scored
  against it.
- Weigh the seniority rank and the core skills of each candidate against the person's stated skills and
  years of experience. A title containing a seniority word is weak evidence; the work is strong evidence.
- "confidence" is "high" only when one candidate clearly fits and the others clearly do not.
- "reason" is one short sentence for a human reading logs. Nothing depends on it."""


class AdjudicationVerdict(BaseModel):
    model_config = ConfigDict(extra="ignore")

    level_id: Optional[str] = None
    confidence: str
    reason: str = ""

    @field_validator("level_id")
    @classmethod
    def _blank_is_null(cls, v: Optional[str]) -> Optional[str]:
        text = str(v or "").strip()
        return text or None

    @field_validator("confidence")
    @classmethod
    def _confidence_vocab(cls, v: str) -> str:
        val = str(v or "").strip().lower()
        if val not in ("low", "medium", "high"):
            raise ValueError("must be one of: low, medium, high")
        return val

    @field_validator("reason")
    @classmethod
    def _truncate_reason(cls, v: str) -> str:
        return str(v or "").strip()[:MAX_REASON_CHARS]


def parse_adjudication_verdict(
    text: str,
    *,
    allowed_level_ids: frozenset[str],
) -> Tuple[bool, Optional[AdjudicationVerdict], List[str]]:
    """``parse_and_validate`` for ``complete_with_schema_reflection``."""
    try:
        raw = extract_json_object(text)
    except Exception as exc:  # malformed / no JSON at all
        return False, None, [f"response was not a JSON object: {exc}"]
    try:
        verdict = AdjudicationVerdict.model_validate(raw)
    except ValidationError as exc:
        return False, None, format_validation_errors(exc)
    if verdict.level_id is not None and verdict.level_id not in allowed_level_ids:
        return (
            False,
            None,
            [
                f'"level_id" must be one of {sorted(allowed_level_ids)} or null; '
                f'got "{verdict.level_id}"'
            ],
        )
    return True, verdict, []


def _render_request(req: AdjudicationRequest) -> str:
    lines = [f"TITLE: {req.title}", "", "CANDIDATE LEVELS:"]
    for c in req.candidates:
        skills = ", ".join(c.core_skills) or "(none recorded)"
        rank = "unknown" if c.seniority_rank is None else str(c.seniority_rank)
        lines.append(
            f'- level_id: "{c.level_id}" | title: {c.canonical_title} | track: {c.track_id} '
            f"| seniority rank: {rank} | core skills: {skills}"
        )
    return "\n".join(lines)


async def adjudicate(req: AdjudicationRequest) -> Optional[AdjudicationVerdict]:
    """Ask the model to pick. ``None`` when no provider is configured.

    Raises ``SchemaReflectionExhausted`` when the model cannot produce a valid
    answer; the caller floors to the deterministic pick.
    """
    chat = get_chat_provider()
    if chat is None:
        return None

    allowed = frozenset(c.level_id for c in req.candidates)
    messages = [
        {"role": "system", "content": _SYSTEM},
        {"role": "user", "content": _render_request(req)},
    ]
    verdict, meta = await complete_with_schema_reflection(
        chat,
        messages,
        lambda text: parse_adjudication_verdict(text, allowed_level_ids=allowed),
        event_prefix="taxonomy.adjudicate",
    )
    emit_json(
        log,
        logging.INFO,
        "taxonomy.adjudicated",
        title=req.title[:80],
        reason=req.reason,
        chose=verdict.level_id,
        deterministic=req.deterministic_level_id,
        agreed=(verdict.level_id == req.deterministic_level_id),
        attempts=getattr(meta, "attempts", None),
    )
    return verdict
```

Note: `adjudicate` does not pass the profile's skills/YoE yet â€” Task 4 adds them once the async layer
has the profile in hand. The prompt already describes them, and an absent field is omitted rather than
faked.

- [ ] **Step 4: Run the tests to verify they pass**

```powershell
./scripts/dev-test.ps1 tests/test_role_adjudicator.py -v -p no:randomly
```

Expected: `8 passed`

- [ ] **Step 5: Full suite, then commit**

```bash
git add apps/AI/app/services/taxonomy/role_adjudicator.py apps/AI/tests/test_role_adjudicator.py
git commit -m "feat(taxonomy): llm adjudicator over a resolution shortlist"
```

---

## Task 3: Cache verdicts by shape (migration 020)

**Why:** Job titles repeat heavily across users, so in production this should approach one call per novel
ambiguous shape globally rather than one per request. `aspiration_realism_verdict` (018) is the
established pattern.

The shortlist is part of the key because the same title against a different candidate set is a different
question â€” a taxonomy that gains a level must not serve an answer chosen from the old list.

**Files:**
- Create: `infra/sql/020_role_resolution_adjudication.sql`
- Modify: `apps/AI/docker-entrypoint.sh` â€” **same commit**
- Modify: `apps/AI/app/services/taxonomy/role_adjudicator.py`
- Modify: `apps/AI/tests/test_role_adjudicator.py`

**Interfaces:**
- Produces: `shortlist_fingerprint(req) -> str` (sha256 of the sorted level_ids, first 16 hex chars),
  `async _cache_get(...) -> AdjudicationVerdict | None`, `async _cache_put(...) -> None`.
- `adjudicate` checks the cache before calling, and writes after.

- [ ] **Step 1: Write the migration**

Create `infra/sql/020_role_resolution_adjudication.sql`:

```sql
-- Cached adjudication verdicts: one row per (title, candidate shortlist) shape,
-- not per user and not per request.
--
-- Mirrors aspiration_realism_verdict (018): a natural, readable primary key
-- rather than a hash of everything, so a row can be found and inspected by the
-- title that produced it. ``prompt_version`` is part of the key so changing the
-- prompt invalidates by construction instead of by a manual purge.
--
-- The shortlist fingerprint is part of the key because the same title against a
-- different candidate set is a different question: a taxonomy that gains a level
-- must not keep serving an answer that was chosen from the old list.
--
-- ``chosen_level_id`` is nullable on purpose -- "none of these fits" is a real
-- verdict and must be cached, otherwise every request re-asks the question the
-- model already declined.
--
-- Apply after 019_realism_nearer_role_months.sql.

CREATE TABLE IF NOT EXISTS role_resolution_adjudication (
  normalized_title      TEXT NOT NULL,
  shortlist_fingerprint TEXT NOT NULL,
  prompt_version        TEXT NOT NULL,
  chosen_level_id       TEXT,
  confidence            TEXT NOT NULL
    CHECK (confidence IN ('low', 'medium', 'high')),
  reason                TEXT,
  model                 TEXT NOT NULL,
  raw_response          JSONB,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (normalized_title, shortlist_fingerprint, prompt_version)
);

CREATE INDEX IF NOT EXISTS idx_role_resolution_adjudication_created
  ON role_resolution_adjudication (created_at DESC);
```

- [ ] **Step 2: Add it to the entrypoint's hardcoded list**

In `apps/AI/docker-entrypoint.sh`, after the `019_realism_nearer_role_months.sql` line:

```
  020_role_resolution_adjudication.sql
```

Verify nothing is missing:

```bash
cd C:/Dev/Lyftrr
ls -1 infra/sql/*.sql | xargs -n1 basename | sort > /tmp/a.txt
sed -n '/^for f in/,/^do$/p' apps/AI/docker-entrypoint.sh | grep -oE "[a-z0-9_]+\.sql" | sort > /tmp/b.txt
comm -23 /tmp/a.txt /tmp/b.txt
```

Expected output: only `008_taxonomy_and_trajectory_skill_links.sql`, `010_trajectory_activities.sql` and
`bootstrap-pgvector.sql` â€” all three are known dead files (008 was superseded by 015; 010 duplicates
Drizzle's `0024_trajectory_activities.sql`).

- [ ] **Step 3: Apply it locally and confirm idempotency**

```bash
cd C:/Dev/Lyftrr
for i in 1 2 3; do docker exec -i infra-postgres-1 psql -U postgres -d lyftrr -q < infra/sql/020_role_resolution_adjudication.sql && echo "run $i ok"; done
docker exec infra-postgres-1 psql -U postgres -d lyftrr -tA -c "\d role_resolution_adjudication" | head
```

Expected: three `ok` lines, no errors.

- [ ] **Step 4: Write the failing cache tests**

Append to `apps/AI/tests/test_role_adjudicator.py`:

```python
def test_the_fingerprint_depends_on_the_candidate_set() -> None:
    """The same title against a different shortlist is a different question."""
    from app.services.taxonomy.role_adjudicator import shortlist_fingerprint
    from app.services.taxonomy.role_resolution import (
        AdjudicationCandidate,
        AdjudicationRequest,
    )

    def req(ids):
        return AdjudicationRequest(
            title="Group Product Manager",
            candidates=tuple(
                AdjudicationCandidate(i, i, "t", 1, (), 1.0) for i in ids
            ),
            deterministic_level_id=ids[0],
            reason="near_tie",
        )

    a = shortlist_fingerprint(req(["x.a", "x.b"]))
    b = shortlist_fingerprint(req(["x.a", "x.c"]))
    same_order = shortlist_fingerprint(req(["x.b", "x.a"]))
    assert a != b
    assert a == same_order, "order must not change the identity of the question"


@pytest.mark.asyncio
async def test_a_cache_failure_does_not_break_adjudication(monkeypatch) -> None:
    """No pool, no table, unreachable DB -- answer anyway."""
    from app.services.taxonomy import role_adjudicator as ra

    async def boom(*_a, **_k):
        raise RuntimeError("no pool")

    monkeypatch.setattr(ra, "_cache_get", boom)
    assert await ra._cache_get_safe("t", "f") is None
```

- [ ] **Step 5: Run to verify they fail**, then implement

```powershell
./scripts/dev-test.ps1 tests/test_role_adjudicator.py -v -p no:randomly
```

Add to `role_adjudicator.py`:

```python
import hashlib

from ...db import get_pool


def shortlist_fingerprint(req: AdjudicationRequest) -> str:
    """Identity of the question, independent of candidate ordering."""
    joined = "|".join(sorted(c.level_id for c in req.candidates))
    return hashlib.sha256(joined.encode("utf-8")).hexdigest()[:16]
```

```python
async def _cache_get(normalized_title: str, fingerprint: str) -> Optional[AdjudicationVerdict]:
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            """
            SELECT chosen_level_id, confidence, reason
            FROM role_resolution_adjudication
            WHERE normalized_title = $1
              AND shortlist_fingerprint = $2
              AND prompt_version = $3
            """,
            normalized_title,
            fingerprint,
            PROMPT_VERSION,
        )
    if row is None:
        return None
    try:
        return AdjudicationVerdict(
            level_id=row["chosen_level_id"],
            confidence=str(row["confidence"]),
            reason=str(row["reason"] or ""),
        )
    except ValidationError:
        return None


async def _cache_get_safe(normalized_title: str, fingerprint: str) -> Optional[AdjudicationVerdict]:
    """No pool, no table, unreachable DB -- answer the question anyway."""
    try:
        return await _cache_get(normalized_title, fingerprint)
    except Exception as exc:
        emit_json(
            log, logging.DEBUG, "taxonomy.adjudicate.cache_unavailable", op="get", error=str(exc)
        )
        return None


async def _cache_put(
    normalized_title: str,
    fingerprint: str,
    verdict: AdjudicationVerdict,
    *,
    model: str,
) -> None:
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO role_resolution_adjudication (
                    normalized_title, shortlist_fingerprint, prompt_version,
                    chosen_level_id, confidence, reason, model, raw_response
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
                ON CONFLICT (normalized_title, shortlist_fingerprint, prompt_version)
                DO NOTHING
                """,
                normalized_title,
                fingerprint,
                PROMPT_VERSION,
                verdict.level_id,
                verdict.confidence,
                verdict.reason,
                model,
                json.dumps(verdict.model_dump()),
            )
    except Exception as exc:
        emit_json(
            log, logging.DEBUG, "taxonomy.adjudicate.cache_unavailable", op="put", error=str(exc)
        )
```

Then in `adjudicate`, after `allowed = frozenset(...)` and **before** building `messages`:

```python
    normalized = req.title.strip().casefold()
    fingerprint = shortlist_fingerprint(req)
    cached = await _cache_get_safe(normalized, fingerprint)
    if cached is not None:
        emit_json(log, logging.INFO, "taxonomy.adjudicate.cache_hit", title=req.title[:80])
        return cached
```

and immediately before `return verdict`:

```python
    await _cache_put(normalized, fingerprint, verdict, model=getattr(chat, "model_id", "unknown"))
```

- [ ] **Step 6: Run the tests, then the full suite**

Expected: `10 passed` in the file; full suite at baseline.

- [ ] **Step 7: Commit**

```bash
git add infra/sql/020_role_resolution_adjudication.sql apps/AI/docker-entrypoint.sh \
        apps/AI/app/services/taxonomy/role_adjudicator.py apps/AI/tests/test_role_adjudicator.py
git commit -m "feat(taxonomy): cache adjudication verdicts by shape"
```

---

## Task 4: Wire it in, with the deterministic pick as the floor

**Why:** `resolve_profile_roles` must stay synchronous, pure and offline â€” its docstring says so and much
depends on it. Making it async would push `await` into every caller and every test for a path skipped in
the common case, and would bury the deterministic floor inside a coroutine where it cannot be exercised
without an event loop. This is the same shape the realism work used (`a8149d0..c28acaa`).

**Files:**
- Modify: `apps/AI/app/services/taxonomy/role_adjudicator.py`
- Modify: `apps/AI/app/services/bff_trajectory_catalog.py`
- Modify: `apps/AI/tests/test_role_adjudicator.py`

**Interfaces:**
- Produces:
  ```python
  async def resolve_profile_roles_adjudicated(
      current_role: str,
      target_role: str,
      *,
      skill_keys: Sequence[str] = (),
      years_experience: int | None = None,
      skill_proficiency: Mapping[str, int] | None = None,
      industry: str | None = None,
      professional_function: str | None = None,
  ) -> ResolvedRoles
  ```
  Same return type as the sync `resolve_profile_roles`, so every existing consumer is unaffected.

- [ ] **Step 1: Write the failing tests**

Append to `apps/AI/tests/test_role_adjudicator.py`:

```python
@pytest.mark.asyncio
async def test_an_llm_failure_floors_to_the_deterministic_pick(monkeypatch) -> None:
    """Never unresolved-by-failure. A degraded answer is today's answer."""
    from app.services.taxonomy import role_adjudicator as ra
    from app.services.llm_schema_reflect import SchemaReflectionExhausted

    async def boom(_req):
        raise SchemaReflectionExhausted("exhausted")

    monkeypatch.setattr(ra, "adjudicate", boom)
    roles = await ra.resolve_profile_roles_adjudicated(
        "Group Product Manager",
        "VP Product",
        skill_keys=("product_management", "team_leadership", "strategic_thinking"),
        years_experience=10,
    )
    assert roles.start is not None, "the deterministic pick must survive an LLM failure"


@pytest.mark.asyncio
async def test_an_unambiguous_title_never_calls_the_model(monkeypatch) -> None:
    from app.services.taxonomy import role_adjudicator as ra

    called = []

    async def spy(req):
        called.append(req)
        return None

    monkeypatch.setattr(ra, "adjudicate", spy)
    roles = await ra.resolve_profile_roles_adjudicated(
        "SDE-1",
        "Staff Engineer",
        skill_keys=("python", "javascript", "problem_solving"),
        years_experience=2,
    )
    assert roles.start is not None
    assert roles.start.level_id == "product_ic_eng.sde_1"
    assert called == [], "an exact alias must not reach the adjudicator"


@pytest.mark.asyncio
async def test_a_null_verdict_returns_the_leg_to_unresolved(monkeypatch) -> None:
    from app.services.taxonomy import role_adjudicator as ra
    from app.services.taxonomy.role_adjudicator import AdjudicationVerdict

    async def declines(_req):
        return AdjudicationVerdict(level_id=None, confidence="low", reason="none fit")

    monkeypatch.setattr(ra, "adjudicate", declines)
    roles = await ra.resolve_profile_roles_adjudicated(
        "Group Product Manager",
        "VP Product",
        skill_keys=("product_management", "team_leadership", "strategic_thinking"),
        years_experience=10,
    )
    assert roles.start is None
```

- [ ] **Step 2: Run to verify they fail**, then implement

Add to `role_adjudicator.py`'s imports:

```python
from dataclasses import replace
from typing import Mapping, Sequence

from .loader import get_level_by_id
from .role_resolution import (
    _rank_levels_by_skills,
    adjudication_request_for,
    resolve_profile_roles,
)
from ..skills.loader import resolve_profile_skill_keys
from .types import ResolvedRoles
```

Extend `_render_request` so the person's own evidence reaches the model. An absent field is **omitted**,
never written as "unknown" â€” the same rule the realism inputs follow:

```python
def _render_request(
    req: AdjudicationRequest,
    *,
    skill_keys: Sequence[str] = (),
    years_experience: Optional[int] = None,
) -> str:
    lines = [f"TITLE: {req.title}", ""]
    person = []
    if skill_keys:
        person.append(f"- skills: {', '.join(sorted(skill_keys))}")
    if years_experience is not None:
        person.append(f"- years of experience: {years_experience}")
    if person:
        lines.append("PERSON:")
        lines.extend(person)
        lines.append("")
    lines.append("CANDIDATE LEVELS:")
    for c in req.candidates:
        skills = ", ".join(c.core_skills) or "(none recorded)"
        rank = "unknown" if c.seniority_rank is None else str(c.seniority_rank)
        lines.append(
            f'- level_id: "{c.level_id}" | title: {c.canonical_title} | track: {c.track_id} '
            f"| seniority rank: {rank} | core skills: {skills}"
        )
    return "\n".join(lines)
```

Change `adjudicate`'s signature to `async def adjudicate(req, *, skill_keys=(), years_experience=None)`
and pass both through to `_render_request`. Then add the async resolver:

```python
async def _adjudicated_leg(
    title: str,
    leg: Optional[LevelRecord],
    resolution: Optional[ResolvedLevel],
    *,
    profile_keys: frozenset[str],
    years_experience: Optional[int],
) -> Optional[LevelRecord]:
    """One leg, adjudicated if ambiguous. Never raises."""
    if not (title or "").strip():
        return leg
    ranked = _rank_levels_by_skills(profile_keys, years_experience=years_experience)
    req = adjudication_request_for(title, ranked, resolved=resolution)
    if req is None:
        return leg
    try:
        verdict = await adjudicate(
            req, skill_keys=tuple(sorted(profile_keys)), years_experience=years_experience
        )
    except Exception as exc:
        # Any failure -- provider error, timeout, schema exhaustion -- floors to
        # the deterministic pick. Never unresolved-by-failure: a degraded answer
        # is today's answer, not a worse one.
        emit_json(log, logging.WARNING, "taxonomy.adjudicate.floored", title=title[:80], error=str(exc))
        return leg
    if verdict is None:
        return leg
    if verdict.level_id is None:
        # "None of these fits" is a real answer. Unresolved is a state the
        # pipeline handles; a confidently wrong level is not.
        return None
    return get_level_by_id(verdict.level_id) or leg


async def resolve_profile_roles_adjudicated(
    current_role: str,
    target_role: str,
    *,
    skill_keys: Sequence[str] = (),
    years_experience: Optional[int] = None,
    skill_proficiency: Optional[Mapping[str, int]] = None,
    industry: Optional[str] = None,
    professional_function: Optional[str] = None,
) -> ResolvedRoles:
    """``resolve_profile_roles`` plus adjudication of ambiguous legs.

    The sync resolver runs first and unconditionally, so it remains the floor
    and can still be exercised without an event loop.
    """
    roles = resolve_profile_roles(
        current_role,
        target_role,
        skill_keys=skill_keys,
        years_experience=years_experience,
        skill_proficiency=skill_proficiency,
        industry=industry,
        professional_function=professional_function,
    )
    profile_keys = frozenset(resolve_profile_skill_keys(tuple(skill_keys)))
    start = await _adjudicated_leg(
        current_role,
        roles.start,
        roles.start_resolution,
        profile_keys=profile_keys,
        years_experience=years_experience,
    )
    target = await _adjudicated_leg(
        target_role,
        roles.target,
        roles.target_resolution,
        profile_keys=profile_keys,
        years_experience=years_experience,
    )
    return replace(roles, start=start, target=target)
```

`ResolvedRoles` is a frozen dataclass, so `dataclasses.replace` is the way to change a leg. Add
`LevelRecord` and `ResolvedLevel` to the `.types` import line.

- [ ] **Step 3: Run the tests to verify they pass**

Expected: `13 passed` in the file.

- [ ] **Step 4: Call it from the trajectory path**

In `apps/AI/app/services/bff_trajectory_catalog.py`, find `resolve_roles_for_profile` and add an async
sibling that awaits `resolve_profile_roles_adjudicated` with the same arguments. Use it from
`generate_paths_payload_for_profile` only. Leave the sync `resolve_roles_for_profile` in place â€”
`probe_*.py` scripts and several tests call it directly.

- [ ] **Step 5: Full suite and scope check**

```powershell
$env:TRAJECTORY_REFLEXION_ENABLED="false"
./scripts/dev-test.ps1 -q -p no:randomly
```

Expected: 6 failed, baseline + 13 passed.

```bash
git diff --name-only $(git merge-base develop HEAD)..HEAD | grep -E "^(apps/frontend|apps/backend|libs)/" | wc -l
```

Expected: `0`

- [ ] **Step 6: Commit**

```bash
git add apps/AI/app/services/taxonomy/role_adjudicator.py apps/AI/app/services/bff_trajectory_catalog.py apps/AI/tests/test_role_adjudicator.py
git commit -m "feat(taxonomy): adjudicate ambiguous resolutions on the trajectory path"
```

---

## Task 5: Live acceptance

Real providers, seeded harness, **no mock overrides**. Every criterion must be measured, not asserted.

**Files:** Create `docs/role-resolution-adjudication-results.md`

- [ ] **Step 1: Run and record each criterion**

| # | Criterion | How to check |
|---|---|---|
| A1 | `Group Product Manager` is adjudicated and the chosen level is defensible against the three candidates | run it; record the verdict, the reason, and whether it agreed with the deterministic pick |
| A2 | `Product Manager` (66-point margin) makes **no** LLM call | count `taxonomy.adjudicated` events â€” expect zero |
| A3 | A management title whose alias is removed does not land in the IC track | temporarily delete the `Engineering Manager` alias rows, resolve, restore |
| A4 | Repeating a scenario is a cache hit â€” 0 chat calls | run A1 twice; second run makes no provider call |
| A5 | With the LLM forced to fail, the deterministic pick still resolves | set `LLM_CHAT_PROVIDER` to an invalid value |
| A6 | A `level_id` outside the shortlist is rejected, not stored | stub a provider returning an off-list id; assert the row count in `role_resolution_adjudication` does not grow |
| A7 | All 128 frozen cases unchanged | `pytest tests/test_role_synthesis_isolation.py` |
| A8 | Suite at its pre-existing 6 failures | full suite |

- [ ] **Step 2: Run the regression guards**

```powershell
& $python scripts/probes/probe_s3_realism.py
./scripts/dev-test.ps1 -Live  # or run a probe directly:
& $python scripts/probes/probe_marketing_match.py
```

Expected, unchanged:
- S3: `50% Senior Software Engineer to Engineering Manager [BEST]` and `31% ... Chief Technology Officer`
- Marketing: `77.5 / 46.9 / 43.8`, both CMO rows rejected

Both asks are unambiguous, so adjudication must not touch them. **If these move, the gate is firing where
it should not** â€” report it rather than adjusting the numbers.

- [ ] **Step 3: Report provider-call volume**

Count chat, embedding and search calls for the acceptance run and compare against the scenario report's
**55 chat / 19 embedding / 113 Exa** over 18 runs. The spec claims net provider volume falls once the
grounding work is included. **Report the measured numbers**, and if volume rose, say so.

- [ ] **Step 4: Write and commit the results**

```bash
git add docs/role-resolution-adjudication-results.md
git commit -m "docs(taxonomy): adjudication live acceptance results"
```

---

## Deploy notes

Migrations **016, 017, 018, 019, 020** must all run via `lyftrr-ai-migrate` before the AI service is
deployed:

```
gcloud run jobs execute lyftrr-ai-migrate --wait
```

`role_resolution_adjudicate_enabled` defaults to `True` in code. To ship it dark, set
`ROLE_RESOLUTION_ADJUDICATE_ENABLED=false` on **both** `lyftrr-ai` and `lyftrr-ai-celery` â€” setting one
and forgetting the other has silently broken the AI path before (CLAUDE.md hard rule 4).
