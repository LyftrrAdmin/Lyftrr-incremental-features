"""A Riser-added stage must render like a catalog stage.

The defect: a stage added through Edit Roadmap came back with the two strings
"Discuss progress with your manager" and "Block focus time weekly", no bullets,
no Outcome line -- and byte-identical text across two completely different
profiles. See ``my_docs/edit-roadmap/imagerrors/T1`` and ``T9``; fixtures 1 and
2 are those two runs.

What this file proves is the *plumbing*: that rows are authored for exactly the
new milestones, that they arrive additively, in the shape the frontend renders,
keyed on a taxonomy key that survives insert, and that a failing model leaves
the payload exactly as it was. What it deliberately does not prove is row
quality against a real model -- that is measured and asserted by
``scripts/eval_refine_custom_stage.py`` and ``test_refine_custom_stage_eval.py``,
because a stubbed provider can only ever tell you the wiring works.

Grounding note: the default provider is ``mock``, and on ``mock`` both
``derive_milestone_skills`` and ``author_action_rows`` short-circuit to their
deterministic fallbacks. A harness that relied on the default would pass while
testing nothing, so every test here stubs the provider explicitly.
"""

from __future__ import annotations

import copy
import json
from typing import Any, Dict, List, Tuple

import pytest

from app.derivation.prompts import ACTION_AUTHORING_SYSTEM, MILESTONE_SKILLS_SYSTEM
from app.services.bff_trajectory_catalog import ProfileFields
from app.services.skills.loader import lookup_skill_key
from tests.fixtures.refine_custom_stage.cases import CASES, CASES_BY_ID, PLACEHOLDERS

MODULES_WITH_PROVIDER = (
    "app.services.trajectory_refinement",
    "app.derivation.milestone_skills",
    "app.derivation.action_authoring",
)


# ---------------------------------------------------------------------------
# The stub model
# ---------------------------------------------------------------------------


def _milestone_actions_index() -> Dict[str, List[str]]:
    """milestone name -> the actions the enrichment step produced for it."""
    index: Dict[str, List[str]] = {}
    for case in CASES:
        resp = case["enrich_response"]
        for item in resp.get("newStageContent") or []:
            for milestone in item["milestones"]:
                index[milestone["name"]] = list(milestone["recommendedActions"])
        updates = resp.get("freeTextUpdates") or {}
        for item in updates.get("addMilestones") or []:
            milestone = item["milestone"]
            index[milestone["name"]] = list(milestone["recommendedActions"])
    return index


MILESTONE_ACTIONS = _milestone_actions_index()


def _prompt_field(prompt: str, label: str) -> str:
    for line in prompt.splitlines():
        if line.startswith(label):
            return line[len(label) :].strip()
    return ""


def _skills_payload(prompt: str) -> List[Dict[str, str]]:
    """Pull the normalised stage skills back out of the prompt."""
    marker = "Stage skills_to_acquire (normalised):"
    if marker in prompt:
        body = prompt.split(marker, 1)[1]
    elif "Stage skills available to reference:" in prompt:
        body = prompt.split("Stage skills available to reference:", 1)[1]
    else:
        return []
    start = body.index("[")
    depth = 0
    for i, ch in enumerate(body[start:], start):
        depth += (ch == "[") - (ch == "]")
        if depth == 0:
            return json.loads(body[start : i + 1])
    return []


def _rows_for(milestone_name: str, skill_key: str) -> str:
    """Four rows grounded only in text the milestone already contains.

    Deliberately lowercase apart from the leading verb: R11 blocks any
    capitalised term that is not in the source text, and a stub that tripped a
    BLOCK-tier rule would be testing the rule, not the plumbing.
    """
    # The free-text fallback milestone ("Focus: ...") is authored too and has no
    # recorded actions, so the stub answers it the way a model would: always
    # four rows, never two.
    actions = MILESTONE_ACTIONS.get(milestone_name) or [
        "Break the request into one concrete first step",
        "Book the time to do that step this week",
    ]
    rows = [
        {
            "action": action,
            "skillKey": skill_key,
            "details": ["the working notes", "one reviewer comment"],
            "gain": "evidence a reviewer can check without taking your word for it",
        }
        for action in actions[:2]
    ]
    rows.append(
        {
            "action": "Review the result with one peer",
            "skillKey": skill_key,
            "details": ["the review thread", "a list of what changed"],
            "gain": "a second pair of eyes before it becomes a habit",
        }
    )
    rows.append(
        {
            "action": "Write a short note on what changed",
            "skillKey": skill_key,
            "details": ["the note itself", "before and after numbers"],
            "gain": "a record you can point at in a review conversation",
        }
    )
    return json.dumps(
        {
            "description": f"Shows you can carry {milestone_name.lower()} to a finish",
            "rows": rows,
        }
    )


class StubModel:
    """One provider that answers all three prompts in this flow.

    Routing on the system prompt keeps a single object usable under
    ``asyncio.gather``, which is how a stage authors its milestones.
    """

    def __init__(self, enrich_response: Dict[str, Any]) -> None:
        self.enrich_response = enrich_response
        self.calls: List[str] = []
        self.authoring_calls = 0

    async def complete(self, messages: List[Dict[str, str]], **_: Any) -> str:
        system = messages[0]["content"]
        prompt = messages[-1]["content"]

        if system == MILESTONE_SKILLS_SYSTEM:
            self.calls.append("skills")
            skills = _skills_payload(prompt)
            return json.dumps(
                {
                    "skills": [
                        {"skillKey": s["skillKey"], "proficiencyTarget": "intermediate"}
                        for s in skills[:3]
                    ]
                }
            )

        if system == ACTION_AUTHORING_SYSTEM:
            self.calls.append("authoring")
            self.authoring_calls += 1
            skills = _skills_payload(prompt)
            key = skills[0]["skillKey"] if skills else "python"
            return _rows_for(_prompt_field(prompt, "Milestone:"), key)

        self.calls.append("enrich")
        return json.dumps(self.enrich_response)


class AuthoringDownModel(StubModel):
    """Enrichment answers; the authoring and skills calls blow up.

    Scoped that way on purpose. The enrichment call is *not* covered here,
    because `_enrich_with_llm` only catches ValueError/JSONDecodeError/KeyError
    and a transport error from it propagates -- pre-existing behaviour this work
    does not change. What F7 requires is that a failure in the new authoring
    pass cannot fail a refine, and that is what this exercises.
    """

    async def complete(self, messages: List[Dict[str, str]], **kwargs: Any) -> str:
        system = messages[0]["content"]
        if system in (ACTION_AUTHORING_SYSTEM, MILESTONE_SKILLS_SYSTEM):
            raise RuntimeError("provider is down")
        return await super().complete(messages, **kwargs)


class _Settings:
    llm_chat_provider = "gemini"
    trajectory_action_authoring_enabled = True
    trajectory_refine_action_authoring_enabled = True


class _FlagOffSettings(_Settings):
    trajectory_refine_action_authoring_enabled = False


# ---------------------------------------------------------------------------
# Harness
# ---------------------------------------------------------------------------


def install(
    monkeypatch: pytest.MonkeyPatch,
    provider: Any,
    *,
    settings: type = _Settings,
) -> None:
    import app.derivation.action_authoring as authoring
    import app.derivation.milestone_skills as skills_mod
    import app.services.llm_availability as availability
    import app.services.trajectory_refinement as refinement

    for module in (refinement, skills_mod, authoring):
        monkeypatch.setattr(module, "get_chat_provider", lambda: provider)
    for module in (refinement, skills_mod, authoring, availability):
        monkeypatch.setattr(module, "get_settings", lambda: settings())

    async def _no_focus(stages: Any, details: Any, **_: Any) -> Any:
        return details

    monkeypatch.setattr(refinement, "apply_focus_to_details_cache_async", _no_focus)


def profile_of(case: Dict[str, Any]) -> ProfileFields:
    fields = dict(case["profile"])
    fields["skills"] = tuple(fields.get("skills") or ())
    return ProfileFields(**fields)


async def run_case(
    monkeypatch: pytest.MonkeyPatch,
    case: Dict[str, Any],
    *,
    provider: Any = None,
    settings: type = _Settings,
) -> Tuple[Dict[str, Any], Any]:
    from app.services.trajectory_refinement import enrich_refinement_payload

    model = provider if provider is not None else StubModel(case["enrich_response"])
    install(monkeypatch, model, settings=settings)
    payload = await enrich_refinement_payload(
        profile_of(case),
        copy.deepcopy(case["refinement"]),
        copy.deepcopy(case["current"]),
    )
    return payload, model


def stage_named(payload: Dict[str, Any], name: str) -> Dict[str, Any]:
    return next(s for s in payload["stages"] if s["name"] == name)


def authored_milestones(payload: Dict[str, Any], name: str) -> List[Dict[str, Any]]:
    return [
        m for m in stage_named(payload, name)["milestones"] if m.get("taggedActivities")
    ]


# ---------------------------------------------------------------------------
# The cases
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
@pytest.mark.parametrize("case", CASES, ids=[c["id"] for c in CASES])
async def test_every_fixture(monkeypatch: pytest.MonkeyPatch, case: Dict[str, Any]) -> None:
    payload, _model = await run_case(monkeypatch, case)

    for stage_name in case["expect"]["authored_stages"]:
        stage = stage_named(payload, stage_name)
        rows_seen = [m for m in stage["milestones"] if m.get("taggedActivities")]

        if case["expect"]["skip"]:
            # The ladder found no taxonomy key. Skipping is the correct answer:
            # a row keyed on an unrelated skill is dropped at insert anyway.
            assert rows_seen == []
            assert all(
                m["recommendedActions"] for m in stage["milestones"]
            ), "the payload must still be complete when authoring is skipped"
            continue

        assert rows_seen, f"{stage_name} authored nothing"
        for milestone in rows_seen:
            rows = milestone["taggedActivities"]
            assert 3 <= len(rows) <= 7, f"{len(rows)} rows on {milestone['name']}"
            for row in rows:
                assert row["action"].strip()
                assert row["action"] not in PLACEHOLDERS
                assert 2 <= len(row["details"]) <= 4
                assert all(d["text"].strip() for d in row["details"])
                assert row["gain"] and row["gain"].strip()
                assert lookup_skill_key(row["skillKey"]) == row["skillKey"]
            assert milestone["recommendedActions"] == [r["action"] for r in rows]


@pytest.mark.asyncio
async def test_t1_and_t9_action_text_is_distinct(monkeypatch: pytest.MonkeyPatch) -> None:
    """The defect was byte-identical text across two unrelated profiles."""
    t1_payload, _ = await run_case(monkeypatch, CASES_BY_ID["01-t1-verbatim"])
    t9_payload, _ = await run_case(monkeypatch, CASES_BY_ID["02-t9-verbatim"])

    def actions(payload: Dict[str, Any], stage_name: str) -> set[str]:
        out: set[str] = set()
        for milestone in authored_milestones(payload, stage_name):
            out.update(r["action"] for r in milestone["taggedActivities"])
        return out

    t1 = actions(t1_payload, "Vibe coding")
    t9 = actions(t9_payload, "Vibe and Agentic Coding")

    assert t1 and t9
    assert not t1.issubset(t9) and not t9.issubset(t1)
    assert not (t1 & set(PLACEHOLDERS))
    assert not (t9 & set(PLACEHOLDERS))


@pytest.mark.asyncio
async def test_untouched_stages_gain_no_rows(monkeypatch: pytest.MonkeyPatch) -> None:
    """Authoring is for new content only. Existing milestones stay as they are."""
    case = CASES_BY_ID["01-t1-verbatim"]
    payload, _ = await run_case(monkeypatch, case)

    for name in (
        "Hands-On Resharpening & Daily Cadence Rebalancing",
        "Targeted Down-Level Positioning & Execution",
    ):
        for milestone in stage_named(payload, name)["milestones"]:
            assert "taggedActivities" not in milestone
            assert milestone["recommendedActions"] == list(PLACEHOLDERS)


@pytest.mark.asyncio
async def test_free_text_milestone_on_an_existing_stage(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A stage that already had content still gets rows on what free text added."""
    case = CASES_BY_ID["06-free-text-existing-stage"]
    payload, _ = await run_case(monkeypatch, case)

    stage = stage_named(payload, "Experimentation & Modelling Ownership")
    pre_existing = next(m for m in stage["milestones"] if m["name"] == "Ship one A/B test end to end")
    added = next(
        m
        for m in stage["milestones"]
        if m["name"] == "Train and evaluate one model on production data"
    )

    assert "taggedActivities" not in pre_existing
    assert added["taggedActivities"]


@pytest.mark.asyncio
async def test_a_failing_model_leaves_the_payload_alone(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """F7: a refine must complete when authoring cannot. No exception escapes."""
    case = CASES_BY_ID["01-t1-verbatim"]
    payload, _ = await run_case(
        monkeypatch, case, provider=AuthoringDownModel(case["enrich_response"])
    )

    stage = stage_named(payload, "Vibe coding")
    assert stage["milestones"], "the enriched content must still be there"
    assert all("taggedActivities" not in m for m in stage["milestones"])
    # And the payload is still the one today ships: the model's own actions,
    # preserved by T1, not the two placeholders.
    assert all(m["recommendedActions"] for m in stage["milestones"])
    assert all(
        set(m["recommendedActions"]) != set(PLACEHOLDERS) for m in stage["milestones"]
    )


@pytest.mark.asyncio
async def test_flag_off_authors_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    """A8: with the flag off nothing is authored and no authoring call is made."""
    case = CASES_BY_ID["01-t1-verbatim"]
    payload, model = await run_case(monkeypatch, case, settings=_FlagOffSettings)

    assert model.authoring_calls == 0
    assert "authoring" not in model.calls
    for stage in payload["stages"]:
        assert all("taggedActivities" not in m for m in stage["milestones"])


@pytest.mark.asyncio
async def test_the_authoring_pass_is_bounded(monkeypatch: pytest.MonkeyPatch) -> None:
    """A slow model must not hold a refine open. Measured at 145s before this.

    Whatever finished inside the budget is kept; the rest keep the actions the
    enrichment model already wrote, which is a complete payload either way.
    """
    import asyncio

    case = CASES_BY_ID["01-t1-verbatim"]

    class Slow(StubModel):
        async def complete(self, messages: List[Dict[str, str]], **kwargs: Any) -> str:
            if messages[0]["content"] == ACTION_AUTHORING_SYSTEM:
                await asyncio.sleep(5)
            return await super().complete(messages, **kwargs)

    class _Budget(_Settings):
        trajectory_refine_authoring_budget_seconds = 0.25

    started = asyncio.get_running_loop().time()
    payload, _ = await run_case(
        monkeypatch,
        case,
        provider=Slow(case["enrich_response"]),
        settings=_Budget,
    )
    elapsed = asyncio.get_running_loop().time() - started

    assert elapsed < 3, f"the budget did not bound the pass ({elapsed:.1f}s)"
    stage = stage_named(payload, "Vibe coding")
    assert stage["milestones"], "the payload must still be complete"
    assert all(m["recommendedActions"] for m in stage["milestones"])
