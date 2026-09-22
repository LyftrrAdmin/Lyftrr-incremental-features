"""Two things that would be catastrophic and invisible, made impossible to merge.

**The cache.** ``lyftrr:actions:*`` is content-keyed and shared between every
Riser, and it is shareable only because it is keyed on catalog-only text. A
custom stage is Riser-authored free text. One cache write on this path would
leak one Riser's wording into another's roadmap, silently, with a 30-day TTL and
no way to tell from the outside. So the guard is not "do not call the cache" in
a review comment; it is both cache functions patched to raise.

**The contract.** The backend and frontend are not changing for this work
(NF1/A1), which only holds while the refine response stays additive: every key
an un-updated consumer already reads must still be there, with the same type,
and nothing may become required. A payload that is merely *better* but shaped
differently would break a deploy the AI team does not control.

Neither failure shows up in a screenshot, which is why both are tests.
"""

from __future__ import annotations

from typing import Any, Dict, List

import pytest

from tests.fixtures.refine_custom_stage.cases import CASES_BY_ID
from tests.test_refinement_authoring import (
    StubModel,
    _FlagOffSettings,
    authored_milestones,
    run_case,
    stage_named,
)

# Mirrors of apps/backend/src/services/trajectory-activity-rollup.ts:246-248.
# Asserted, not re-derived: if the backend ever tightens one of these, the
# corresponding Pydantic bound is what has to move, and this is where that
# shows up.
MAX_ACTION_DETAILS = 4
ACTION_DETAIL_MAX_LEN = 120
ACTION_GAIN_MAX_LEN = 200
ACTION_MAX_LEN = 500

#: The keys a milestone dict carried before this work. An un-updated backend
#: reads these, so none may disappear or change type.
PRE_EXISTING_MILESTONE_KEYS = {
    "sortOrder",
    "name",
    "description",
    "rationale",
    "recommendedActions",
    "careerValueInr",
}


@pytest.mark.asyncio
async def test_refine_authoring_never_touches_the_shared_cache(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """NF4. This is the only automated guard on it -- never skip or xfail it."""
    import app.derivation.cache as cache

    def explode(*_: Any, **__: Any) -> Any:
        raise AssertionError(
            "the refine path must not read or write lyftrr:actions:* -- that "
            "cache is shared between Risers and this content is not"
        )

    monkeypatch.setattr(cache, "get_cached_action_rows", explode)
    monkeypatch.setattr(cache, "set_cached_action_rows", explode)

    case = CASES_BY_ID["01-t1-verbatim"]
    payload, _ = await run_case(monkeypatch, case)

    assert authored_milestones(payload, "Vibe coding"), (
        "the run has to actually author rows, or this test proves nothing"
    )


@pytest.mark.asyncio
async def test_the_response_is_additive_only(monkeypatch: pytest.MonkeyPatch) -> None:
    """NF2/D5: an un-updated backend must keep working against this payload.

    Compared against the same refine with the flag off, which is the rollback
    state and therefore the shape the backend is guaranteed today. Every
    pre-existing key keeps its type; only `recommendedActions` and `description`
    may change value, because rewriting those is what the authoring pass is for;
    and `taggedActivities` is the only key added.
    """
    case = CASES_BY_ID["01-t1-verbatim"]
    off_payload, off_model = await run_case(
        monkeypatch, case, settings=_FlagOffSettings
    )
    on_payload, _ = await run_case(monkeypatch, case)

    assert off_model.authoring_calls == 0
    assert set(off_payload.keys()) == set(on_payload.keys())

    may_change = {"recommendedActions", "description"}

    for off_stage, on_stage in zip(off_payload["stages"], on_payload["stages"]):
        assert off_stage["name"] == on_stage["name"]
        assert set(off_stage.keys()) == set(on_stage.keys())
        assert len(off_stage["milestones"]) == len(on_stage["milestones"])

        for before, after in zip(off_stage["milestones"], on_stage["milestones"]):
            assert PRE_EXISTING_MILESTONE_KEYS <= set(before.keys())
            added = set(after.keys()) - set(before.keys())
            assert added <= {"taggedActivities"}, f"unexpected new keys: {added}"

            for key, old in before.items():
                assert key in after, f"{key} disappeared"
                assert type(after[key]) is type(old), f"{key} changed type"
                if key not in may_change:
                    assert after[key] == old, f"{key} changed value"

            assert isinstance(after["recommendedActions"], list)
            assert all(isinstance(a, str) for a in after["recommendedActions"])


@pytest.mark.asyncio
async def test_field_limits_match_the_backend_coercion(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Rows must already fit what the backend would clip them to."""
    payload, _ = await run_case(monkeypatch, CASES_BY_ID["01-t1-verbatim"])

    rows: List[Dict[str, Any]] = [
        row
        for milestone in authored_milestones(payload, "Vibe coding")
        for row in milestone["taggedActivities"]
    ]
    assert rows

    for row in rows:
        assert len(row["action"]) <= ACTION_MAX_LEN
        assert len(row["details"]) <= MAX_ACTION_DETAILS
        assert all(len(d["text"]) <= ACTION_DETAIL_MAX_LEN for d in row["details"])
        assert row["gain"] is None or len(row["gain"]) <= ACTION_GAIN_MAX_LEN
        # The frontend reads camelCase. `by_alias=True` is what produces it, and
        # a snake_case key here renders an empty panel rather than an error.
        assert "skillKey" in row and "skill_key" not in row
        assert "needsReview" in row


@pytest.mark.asyncio
async def test_no_profile_text_reaches_an_authoring_prompt(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The organisation constraint: no Riser PII in a model prompt.

    `action_source_text` is catalog-only by construction on the derivation path.
    On this path the source is the Riser's own roadmap, so the check that
    matters is narrower but sharper: the free-text career ambition and the role
    strings must not be in the authoring prompt.
    """
    case = CASES_BY_ID["01-t1-verbatim"]
    captured: List[str] = []

    class Recording(StubModel):
        async def complete(self, messages: List[Dict[str, str]], **kwargs: Any) -> str:
            captured.append(messages[-1]["content"])
            return await super().complete(messages, **kwargs)

    await run_case(monkeypatch, case, provider=Recording(case["enrich_response"]))

    ambition = case["profile"]["career_ambition"]
    # The enrichment prompt legitimately carries the profile; the authoring
    # prompts are the ones that must not.
    authoring_prompts = [p for p in captured if p.startswith("Milestone:")]
    assert authoring_prompts
    for prompt in authoring_prompts:
        assert ambition not in prompt
        assert case["profile"]["current_role"] not in prompt
