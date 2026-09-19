"""The LLM decides realism; the deterministic scorer supplies inputs and the floor.

See ``docs/realism-llm-decision-spec.md``. Three things are asserted here that
the deterministic scorer cannot assert about itself:

* the raw measurements go into the prompt and the **missing** ones stay out
  (Sec 1.2 -- the bug is a constant standing in for a measurement);
* an unrealistic verdict reaches the payload even when the deterministic score
  is comfortably above the trigger;
* every failure mode -- provider error, schema exhaustion, no provider at all --
  lands on today's deterministic answer, not on an inverted or missing one.

The live acceptance scenarios (R1-R5) run against real providers on the seeded
harness, not here.
"""

from __future__ import annotations

import json
import logging
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, patch

import pytest

from app.config import Settings
from app.services.aspiration_realism_llm import (
    RealismInputs,
    RealismVerdict,
    build_realism_inputs,
    cache_key_for,
    decide_aspiration_realism,
    parse_realism_verdict,
    render_inputs_block,
    timeline_band,
)
from app.services.bff_trajectory_catalog import ProfileFields, resolve_roles_for_profile
from app.services.taxonomy.loader import load_taxonomy_from_json
from tests.conftest import make_trajectory_item


def _settings(**overrides: Any) -> Settings:
    base: Dict[str, Any] = {
        "aspiration_realism_trigger_score": 40.0,
        "aspiration_realism_max_levels_per_year": 1.0,
        "aspiration_realism_domain_switch_min_years": 3.0,
        "aspiration_realism_llm_enabled": True,
        "llm_chat_provider": "vertex",
    }
    base.update(overrides)
    return Settings(**base)


class _ScriptedChat:
    """Returns each scripted completion in turn; counts the calls."""

    def __init__(self, replies: List[str]) -> None:
        self.replies = list(replies)
        self.calls: List[List[dict]] = []

    async def complete(self, messages: List[dict], **kwargs: Any) -> str:
        self.calls.append([dict(m) for m in messages])
        if not self.replies:
            raise AssertionError("chat called more times than the script allows")
        return self.replies.pop(0)


def _verdict_json(**overrides: Any) -> str:
    body = {
        "realistic": False,
        "typical_months_min": 96,
        "typical_months_max": 180,
        "nearer_role": "Engineering Manager",
        "confidence": "high",
    }
    body.update(overrides)
    return json.dumps(body)


async def _decide(
    profile: ProfileFields,
    *,
    chat: Any,
    catalog_items: Optional[List[Any]] = None,
    settings: Optional[Settings] = None,
    cached: Optional[RealismVerdict] = None,
) -> Dict[str, Any]:
    """Run the decider with the provider, grounding and cache all stubbed.

    Grounding and the cache are real network/DB in production; here they are
    pinned so a test asserts the decision logic and nothing else.
    """
    puts: List[Any] = []

    async def _put(key: Any, verdict: Any, **kwargs: Any) -> None:
        puts.append((key, verdict))

    with patch(
        "app.services.aspiration_realism_llm.get_chat_provider", return_value=chat
    ), patch(
        "app.services.aspiration_realism_llm._grounding_for",
        new=AsyncMock(return_value=""),
    ), patch(
        "app.services.aspiration_realism_llm._cache_get",
        new=AsyncMock(return_value=cached),
    ), patch(
        "app.services.aspiration_realism_llm._cache_put", new=_put
    ):
        out = await decide_aspiration_realism(
            profile,
            catalog_items=catalog_items or [],
            settings=settings or _settings(),
        )
    out["_cachePuts"] = puts
    return out


# --------------------------------------------------------------------------
# Cache key
# --------------------------------------------------------------------------


def test_timeline_band_is_coarse_enough_to_actually_hit() -> None:
    """"2 years" and "23 months" must be one shape, not two.

    Keyed on the raw month count the cache would approach one call per
    request, which is the thing it exists to prevent (spec Sec 2.4).
    """
    assert timeline_band(24) == timeline_band(23) == timeline_band(13) == "13-24m"
    assert timeline_band(12) == timeline_band(7) == "7-12m"
    assert timeline_band(None) == "unstated"
    assert timeline_band(240) == "97m+"


def test_cache_key_normalizes_the_titles() -> None:
    a = cache_key_for(
        ProfileFields(current_role="Junior SWE", target_role="CTO", target_timeline="2 years"),
        24,
    )
    b = cache_key_for(
        ProfileFields(
            current_role="  junior  SWE! ", target_role="cto", target_timeline="24 months"
        ),
        24,
    )
    assert a == b


# --------------------------------------------------------------------------
# Inputs: raw measurements, omitted when they cannot be taken
# --------------------------------------------------------------------------


def test_unresolvable_legs_are_absent_from_the_prompt_not_defaulted() -> None:
    """Sec 1.2, asserted directly.

    The deterministic scorer substitutes ``level_distance = 0`` for two
    unresolvable roles and that constant returns 90 on the pace leg. Here the
    measurement simply is not there, so no constant can point the wrong way.
    """
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Registered Nurse",
        target_role="Investment Banker",
        years_experience=3,
        target_timeline="1 year",
    )
    roles = resolve_roles_for_profile(profile)
    assert roles.start is None and roles.target is None, "fixture assumes neither resolves"

    inputs = build_realism_inputs(profile, roles, [])
    assert inputs.seniority_gap is None
    assert inputs.current_seniority_rank is None
    assert inputs.target_seniority_rank is None
    assert inputs.cross_track is None

    block = render_inputs_block(inputs)
    assert "Seniority gap" not in block
    assert "seniority rank" not in block
    assert "Crosses into a different professional track" not in block
    # The stated timeline IS known, and must be there.
    assert "Stated timeline (months): 12" in block


def test_catalog_duration_is_only_used_when_a_row_actually_matched() -> None:
    """Real data or nothing.

    ``assess_aspiration_realism`` falls back to ``_estimate_months_from_levels``
    and to a flat 120-180 for executive-sounding titles. Those are the invented
    constants; they must not reach the prompt dressed as catalog evidence.
    """
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Chief Technology Officer",
        years_experience=1,
        target_timeline="2 years",
    )
    roles = resolve_roles_for_profile(profile)
    assert build_realism_inputs(profile, roles, []).catalog_typical_months_min is None

    item = make_trajectory_item(
        trajectory_id="traj_sde1_sde2",
        title="SDE-1 to SDE-2",
        start_title="Software Engineer I",
        target_title="Senior Software Engineer",
        document={
            "start_level_id": "product_ic_eng.sde_1",
            "target_level_id": "product_ic_eng.sde_2",
            "total_duration_months_min": 18,
            "total_duration_months_max": 36,
        },
    )
    grounded = build_realism_inputs(profile, roles, [item])
    assert grounded.catalog_typical_months_min == 18
    assert grounded.catalog_typical_months_max == 36


def test_mappable_rungs_are_offered_when_a_leg_resolves_and_omitted_when_none_does() -> None:
    """Vocabulary, not pressure.

    Live, the first R1 answer was "Tech Lead" -- defensible, unmappable, and
    therefore unable to carry the card re-target, which put "aim at Tech Lead"
    back above an 81% best match for the goal just called unrealistic. The list
    exists so a mappable answer is available; it must be absent when neither
    leg resolves, because there is then nothing to offer and nothing to imply.
    """
    load_taxonomy_from_json()
    reachable = ProfileFields(
        current_role="Junior Software Engineer",
        target_role="Chief Technology Officer",
        years_experience=1,
        target_timeline="2 years",
    )
    rungs = build_realism_inputs(
        reachable, resolve_roles_for_profile(reachable), []
    ).mappable_rungs
    assert rungs, "both legs resolve; the rungs between them are known"
    assert "Chief Technology Officer" not in rungs, "the target is not a rung on the way"
    assert "Engineering Manager" in rungs
    assert "Senior Software Engineer" not in rungs, (
        "the current IC ladder is not on the way to a management target -- offering it got "
        "exactly that answer back and collapsed the S3 card set to tier=different_track"
    )

    unplaceable = ProfileFields(
        current_role="Registered Nurse",
        target_role="Investment Banker",
        years_experience=3,
        target_timeline="2 years",
    )
    inputs = build_realism_inputs(unplaceable, resolve_roles_for_profile(unplaceable), [])
    assert inputs.mappable_rungs == ()
    assert "can already map" not in render_inputs_block(inputs)


def test_render_omits_grounding_when_there_is_none() -> None:
    block = render_inputs_block(RealismInputs(current_title="A", target_title="B"))
    assert "Web grounding" not in block
    assert block.splitlines()[:2] == [
        "Current role (as stated): A",
        "Target role (as stated): B",
    ]


# --------------------------------------------------------------------------
# Output schema
# --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "payload,expected_error_fragment",
    [
        ('{"realistic": false, "typical_months_min": 96, "typical_months_max": 180,'
         ' "nearer_role": null, "confidence": "high"}', "nearer_role: required"),
        ('{"realistic": false, "typical_months_min": 96, "typical_months_max": 180,'
         ' "nearer_role": "Chief Technology Officer", "confidence": "high"}',
         "is effectively the stated target"),
        ('{"realistic": false, "typical_months_min": 96, "typical_months_max": 180,'
         ' "nearer_role": "your next role", "confidence": "high"}', "placeholder"),
        # Measured live: the model's first R1 answer. A real promotion, but the
        # current title with the seniority word dropped -- and re-targeting the
        # cards onto it would score them against the role the Riser is in.
        ('{"realistic": false, "typical_months_min": 96, "typical_months_max": 180,'
         ' "nearer_role": "Software Engineer", "confidence": "high"}',
         "is a rephrasing of the current role"),
        ('{"realistic": true, "typical_months_min": 96, "typical_months_max": 180,'
         ' "nearer_role": "Engineering Manager", "confidence": "high"}', "must be null when realistic"),
        ('{"realistic": false, "typical_months_min": 180, "typical_months_max": 96,'
         ' "nearer_role": "Engineering Manager", "confidence": "high"}', "typical_months_max"),
        ('{"realistic": true, "typical_months_min": 96, "typical_months_max": 180,'
         ' "nearer_role": null, "confidence": "certain"}', "confidence"),
        ("not json at all", "JSON"),
    ],
)
def test_unusable_verdicts_are_rejected_with_a_correctable_error(
    payload: str, expected_error_fragment: str
) -> None:
    """Every rule that decides *usability* is checked where it can be retried.

    ``nearer_role`` in particular is what the whole card set gets re-scored
    against since bfb7dbe, so a placeholder or a restatement of the target is a
    validation failure fed back to the model, not a cosmetic wart passed on.
    """
    ok, value, errors = parse_realism_verdict(
        payload,
        target_role="Chief Technology Officer",
        current_role="Junior Software Engineer",
    )
    assert ok is False and value is None
    assert any(expected_error_fragment in e for e in errors), errors


def test_a_well_formed_verdict_parses() -> None:
    ok, value, errors = parse_realism_verdict(
        _verdict_json(),
        target_role="Chief Technology Officer",
        current_role="Junior Software Engineer",
    )
    assert ok is True and errors == []
    assert isinstance(value, RealismVerdict)
    assert value.nearer_role == "Engineering Manager"


# --------------------------------------------------------------------------
# The decision reaches the payload
# --------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_two_unresolvable_roles_can_now_be_judged_unrealistic() -> None:
    """R2, at unit scale.

    ``Registered Nurse -> Investment Banker in 2 years``: neither leg resolves,
    so ``level_distance`` becomes the 0 of "no distance to travel", the pace leg
    returns 90 for it, and the blend lands at 42 -- above the 40 trigger. The
    scorer rates a two-year jump between two professions it cannot even place
    as grounded. The verdict is what decides now.
    """
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Registered Nurse",
        target_role="Investment Banker",
        years_experience=3,
        target_timeline="2 years",
    )
    from app.services.aspiration_realism import assess_aspiration_realism

    deterministic = assess_aspiration_realism(
        profile, catalog_items=[], settings=_settings()
    )
    assert deterministic["requiresRealityCheck"] is False, (
        "this test is pointless if the deterministic scorer already fires"
    )

    chat = _ScriptedChat([_verdict_json(nearer_role="Financial Analyst")])
    out = await _decide(profile, chat=chat)

    assert out["requiresRealityCheck"] is True
    assert out["realismDecidedBy"] == "llm"
    assert out["realisticNearestStep"] == "Financial Analyst"
    assert out["suggestedNearTermTargets"][0]["title"] == "Financial Analyst"
    # The displayed score must not contradict the verdict it sits above.
    assert out["aspirationRealismScore"] < 40
    assert out["edgeScenario"] is not None
    assert len(chat.calls) == 1


@pytest.mark.asyncio
async def test_a_plausible_ask_is_left_alone() -> None:
    """R3 at unit scale: realistic means no reality check and no suggestion."""
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Marketing Analyst",
        target_role="Marketing Manager",
        years_experience=3,
        target_timeline="2 years",
    )
    chat = _ScriptedChat([_verdict_json(realistic=True, nearer_role=None)])
    out = await _decide(profile, chat=chat)

    assert out["requiresRealityCheck"] is False
    assert out["edgeScenario"] is None
    assert out["aspirationRealismScore"] >= 40


@pytest.mark.asyncio
async def test_a_nearer_role_that_resolves_is_flagged_as_resolved() -> None:
    """Sec 2.3. The flag is what ``retarget_cards_to_nearer_goal`` needs.

    A suggestion that resolves to a level can carry the card re-target; one
    that does not is still offered but must be distinguishable, because
    silently adopting an unresolvable suggestion as the new target is how the
    endless Reality Check loop happened before.
    """
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Junior Software Engineer",
        target_role="Chief Technology Officer",
        years_experience=1,
        target_timeline="2 years",
    )
    resolved = await _decide(
        profile, chat=_ScriptedChat([_verdict_json(nearer_role="Engineering Manager")])
    )
    assert resolved["nearerStepResolved"] is True
    assert resolved["realisticNearestStep"] == "Engineering Manager"

    unresolved = await _decide(
        profile,
        chat=_ScriptedChat([_verdict_json(nearer_role="Fractional Platform Wrangler")]),
    )
    assert unresolved["nearerStepResolved"] is False
    assert unresolved["realisticNearestStep"] == "Fractional Platform Wrangler"


@pytest.mark.asyncio
async def test_the_nearest_step_is_always_selectable() -> None:
    """The contract the old ``test_qa_to_cto_...`` test asserted, now met here.

    Showing a nearest step without a matching entry in
    ``suggestedNearTermTargets`` hides the "Nearer Goal, Faster" action -- the
    Bala row 180 defect. The deterministic heuristic no longer names the step
    ("Senior QA" was its output); the decider does, and the pairing still has
    to hold.
    """
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="QA",
        target_role="CTO",
        years_experience=4,
        target_timeline="3 years",
    )
    out = await _decide(
        profile, chat=_ScriptedChat([_verdict_json(nearer_role="Senior QA Engineer")])
    )
    assert out["requiresRealityCheck"] is True
    assert out["realisticNearestStep"]
    assert out["realisticNearestStep"].lower() not in ("n/a", "your next role")
    assert out["suggestedNearTermTargets"]
    assert out["suggestedNearTermTargets"][0]["title"] == out["realisticNearestStep"]


@pytest.mark.asyncio
async def test_an_unresolvable_pair_still_gets_a_selectable_nearer_step() -> None:
    """The contract the old ``test_nurse_to_neurosurgeon_...`` test asserted.

    Neither leg resolves, so the taxonomy can offer nothing and
    ``suggestedNearTermTargets`` came back empty. The decider is not limited to
    the taxonomy's 17 curated levels, so the step is named and selectable.
    """
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Junior Nurse",
        target_role="Neurosurgeon",
        years_experience=1,
        target_timeline="3 years",
    )
    out = await _decide(
        profile, chat=_ScriptedChat([_verdict_json(nearer_role="Staff Nurse")])
    )
    assert out["realisticNearestStep"] == "Staff Nurse"
    assert out["realisticNearestStep"] != profile.current_role
    assert out["suggestedNearTermTargets"]
    assert out["suggestedNearTermTargets"][0]["title"] == out["realisticNearestStep"]


# --------------------------------------------------------------------------
# Schema reflection and the failure floor
# --------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_a_bad_first_answer_is_corrected_not_discarded() -> None:
    chat = _ScriptedChat(
        [
            _verdict_json(nearer_role="Chief Technology Officer"),  # == the target
            _verdict_json(nearer_role="Engineering Manager"),
        ]
    )
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Junior Software Engineer",
        target_role="Chief Technology Officer",
        years_experience=1,
        target_timeline="2 years",
    )
    out = await _decide(profile, chat=chat)
    assert out["realisticNearestStep"] == "Engineering Manager"
    assert len(chat.calls) == 2
    # The correction has to say what was wrong, or the retry is a coin flip.
    assert "nearer_role" in chat.calls[1][-1]["content"]


@pytest.mark.asyncio
async def test_provider_error_falls_back_to_the_deterministic_verdict() -> None:
    """R5. Degraded floor, never an inverted answer."""
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Staff Engineer",
        years_experience=3,
        target_timeline="1 year",
    )
    catalog = [
        make_trajectory_item(
            trajectory_id="traj_staff",
            title="SDE-1 to Staff",
            start_title="Software Engineer I",
            target_title="Staff Engineer",
            document={
                "start_level_id": "product_ic_eng.sde_1",
                "target_level_id": "product_ic_eng.sde_3",
                "total_duration_months_min": 48,
                "total_duration_months_max": 72,
            },
        )
    ]

    class _Broken:
        async def complete(self, *a: Any, **k: Any) -> str:
            raise RuntimeError("503 provider unavailable")

    out = await _decide(profile, chat=_Broken(), catalog_items=catalog)
    assert out["realismDecidedBy"] == "deterministic"
    assert out["requiresRealityCheck"] is True
    assert out["signals"]["catalogTypicalMonthsMin"] == 48
    assert out["typicalTimelineLabel"] == "4-6 years"


@pytest.mark.asyncio
async def test_schema_exhaustion_falls_back_to_the_deterministic_verdict() -> None:
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Staff Engineer",
        years_experience=3,
        target_timeline="1 year",
    )
    chat = _ScriptedChat(["nope"] * 8)
    out = await _decide(profile, chat=chat)
    assert out["realismDecidedBy"] == "deterministic"
    assert "realismConfidence" not in out
    assert len(chat.calls) >= 2, "the reflection budget must actually be spent"


@pytest.mark.asyncio
async def test_no_real_provider_means_no_call_at_all() -> None:
    """Mock-provider runs must not pay for, or depend on, a decision call."""
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="SDE-1", target_role="SDE-2", years_experience=2, target_timeline="2 years"
    )
    chat = _ScriptedChat([])  # any call raises
    out = await _decide(profile, chat=chat, settings=_settings(llm_chat_provider="mock"))
    assert out["realismDecidedBy"] == "deterministic"
    assert chat.calls == []


@pytest.mark.asyncio
async def test_the_flag_off_is_the_rollback() -> None:
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="SDE-1", target_role="SDE-2", years_experience=2, target_timeline="2 years"
    )
    chat = _ScriptedChat([])
    out = await _decide(
        profile, chat=chat, settings=_settings(aspiration_realism_llm_enabled=False)
    )
    assert out["realismDecidedBy"] == "deterministic"
    assert chat.calls == []


# --------------------------------------------------------------------------
# Cache
# --------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_a_cache_hit_makes_no_call_and_returns_the_same_verdict() -> None:
    """R4. The cache is what makes the verdict stable across page loads."""
    load_taxonomy_from_json()
    profile = ProfileFields(
        current_role="Junior Software Engineer",
        target_role="Chief Technology Officer",
        years_experience=1,
        target_timeline="2 years",
    )
    live = _ScriptedChat([_verdict_json(nearer_role="Engineering Manager")])
    first = await _decide(profile, chat=live)
    assert first["realismCacheHit"] is False
    assert len(live.calls) == 1
    key, verdict = first["_cachePuts"][0]
    assert key.timeline_band == "13-24m"

    second = await _decide(profile, chat=_ScriptedChat([]), cached=verdict)
    assert second["realismCacheHit"] is True
    assert second["requiresRealityCheck"] == first["requiresRealityCheck"]
    assert second["realisticNearestStep"] == first["realisticNearestStep"]
    assert second["typicalTimelineLabel"] == first["typicalTimelineLabel"]
    assert second["aspirationRealismScore"] == first["aspirationRealismScore"]


# --- The nearer step's own horizon (D2) ----------------------------------
# suggestedNearTermTargets[].timelineLabel was built from typical_months_*,
# the months for the FULL ASPIRATION. Live, that captioned "Engineering
# Manager" as 10-15 years on a 2-year ask and "Marketing Analytics Manager"
# as 8-12 years -- identical to typicalTimelineLabel every time, and longer
# than the goal each was supposedly a nearer step toward.


def _verdict(**kw):
    from app.services.aspiration_realism_llm import RealismVerdict

    base = dict(
        realistic=False,
        typical_months_min=120,
        typical_months_max=180,
        nearer_role="Engineering Manager",
        confidence="high",
    )
    base.update(kw)
    return RealismVerdict(**base)


def test_nearer_role_months_are_kept_when_they_are_actually_nearer() -> None:
    v = _verdict(nearer_role_months_min=24, nearer_role_months_max=36)
    assert v.nearer_role_months_min == 24
    assert v.nearer_role_months_max == 36


def test_nearer_role_months_are_dropped_when_not_nearer_than_the_goal() -> None:
    """A step that takes as long as the full goal is not a step."""
    v = _verdict(nearer_role_months_min=180, nearer_role_months_max=240)
    assert v.nearer_role_months_min is None
    assert v.nearer_role_months_max is None


def test_half_a_range_is_not_a_range() -> None:
    v = _verdict(nearer_role_months_min=24, nearer_role_months_max=None)
    assert v.nearer_role_months_min is None
    assert v.nearer_role_months_max is None


def test_an_inverted_range_is_repaired_not_rejected() -> None:
    v = _verdict(nearer_role_months_min=36, nearer_role_months_max=24)
    assert (v.nearer_role_months_min, v.nearer_role_months_max) == (24, 36)


def test_a_realistic_verdict_carries_no_nearer_horizon() -> None:
    v = _verdict(
        realistic=True,
        nearer_role=None,
        nearer_role_months_min=24,
        nearer_role_months_max=36,
    )
    assert v.nearer_role_months_min is None
    assert v.nearer_role_months_max is None


# ---------------------------------------------------------------------------
# Cache observability and key bounds
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_cache_unavailable_is_logged_at_warning(caplog) -> None:
    """A dead verdict cache must be visible without turning DEBUG on.

    `app.main` pins the `app.*` tree at Settings.log_level (INFO by default), so
    a DEBUG record here is unreachable in every environment. That matters: if
    migration 018 has not run, or the pool never initialised, every request pays
    a full Gemini call while producing no signal at all. The event is exceptional
    by definition, so it is a WARNING.
    """
    from app.services import aspiration_realism_llm as mod

    key = mod.cache_key_for(
        ProfileFields(current_role="SDE-1", target_role="Staff Engineer"), 24
    )
    with patch("app.db.get_pool", AsyncMock(side_effect=RuntimeError("no pool"))):
        with caplog.at_level(logging.DEBUG, logger="app"):
            assert await mod._cache_get(key) is None

    records = [r for r in caplog.records if "realism.cache_unavailable" in r.getMessage()]
    assert records, "the dead-cache event was not emitted at all"
    assert all(r.levelno >= logging.WARNING for r in records), [
        (r.levelname, r.getMessage()) for r in records
    ]


def test_cache_key_titles_are_capped() -> None:
    """Both titles live in migration 018's btree PRIMARY KEY, whose index tuple
    tops out at 2704 bytes. Uncapped, a long pair makes the INSERT raise inside
    `_cache_put`'s blanket except -- a permanent, silent cache miss."""
    from app.services import aspiration_realism_llm as mod

    key = mod.cache_key_for(
        ProfileFields(current_role="Senior " * 400, target_role="Principal " * 400), 24
    )
    assert len(key.normalized_current_title) <= mod.MAX_TITLE_CHARS
    assert len(key.normalized_target_title) <= mod.MAX_TITLE_CHARS


def test_apply_verdict_carries_the_catalog_id_forward() -> None:
    """A fired reality check must not hand the Riser a dead suggestion.

    The deterministic scorer builds suggestedNearTermTargets from catalog rows,
    each with a real catalogTrajectoryId. apply_verdict used to replace the
    whole list with a single LLM-titled entry whose id was hardcoded None -- and
    since the LLM path is the production path, EVERY fired reality check shipped
    a suggestion with no trajectory behind it. Observed as the S5 defect.
    """
    from app.services.aspiration_realism_llm import RealismVerdict, apply_verdict

    base = {
        "aspirationRealismScore": 46,
        "requiresRealityCheck": False,
        "suggestedNearTermTargets": [
            {
                "title": "Engineering Manager",
                "timelineLabel": "2-3 years",
                "catalogTrajectoryId": "traj_em_real",
                "rationale": "Catalog path target achievable sooner than the long-term goal",
            }
        ],
    }
    verdict = RealismVerdict(
        realistic=False,
        typical_months_min=120,
        typical_months_max=180,
        nearer_role="Engineering Manager",
        nearer_role_months_min=24,
        nearer_role_months_max=36,
        confidence="high",
    )
    out = apply_verdict(
        base,
        verdict,
        profile=ProfileFields(current_role="SDE-1", target_role="Chief Technology Officer"),
        settings=Settings(llm_chat_provider="mock"),
    )
    suggestions = out["suggestedNearTermTargets"]
    assert len(suggestions) == 1
    assert suggestions[0]["catalogTrajectoryId"] == "traj_em_real"


def test_apply_verdict_looks_the_id_up_in_the_catalog() -> None:
    """When no base suggestion names the step, fall back to a catalog row whose
    TARGET title is that step. Only a step nothing covers gets None."""
    from app.services.aspiration_realism_llm import RealismVerdict, apply_verdict
    from tests.conftest import make_trajectory_item

    base = {"aspirationRealismScore": 46, "suggestedNearTermTargets": []}
    items = [
        make_trajectory_item(
            trajectory_id="traj_from_catalog",
            title="SDE to Engineering Manager",
            start_title="SDE-1",
            target_title="Engineering Manager",
        )
    ]
    verdict = RealismVerdict(
        realistic=False,
        typical_months_min=120,
        typical_months_max=180,
        nearer_role="Engineering Manager",
        nearer_role_months_min=24,
        nearer_role_months_max=36,
        confidence="high",
    )
    profile = ProfileFields(current_role="SDE-1", target_role="Chief Technology Officer")
    settings = Settings(llm_chat_provider="mock")

    out = apply_verdict(base, verdict, profile=profile, settings=settings, catalog_items=items)
    assert out["suggestedNearTermTargets"][0]["catalogTrajectoryId"] == "traj_from_catalog"

    # A step nothing covers stays honest about it.
    uncovered = verdict.model_copy(update={"nearer_role": "Principal Astronaut"})
    out2 = apply_verdict(base, uncovered, profile=profile, settings=settings, catalog_items=items)
    assert out2["suggestedNearTermTargets"][0]["catalogTrajectoryId"] is None


def test_apply_verdict_rejects_a_loosely_matching_catalog_row() -> None:
    """A catalog row whose target title merely CONTAINS the step's title must
    not be attached as the step's catalogTrajectoryId.

    ``_titles_effectively_equal`` is a substring match with a 6-character
    minimum -- it is meant to catch the "same role, reworded" case, not to
    stand in for genuine title equality. Using it to pick a catalog row for
    the nearer-step id meant "Engineering Manager" matched a row targeting
    "Senior Engineering Manager" and carried that row's id forward: the Riser
    is shown "Engineering Manager" as the nearer step but handed a trajectory
    that actually leads to the more senior "Senior Engineering Manager" role.
    A wrong id is worse than None here because it is clickable.
    """
    from app.services.aspiration_realism_llm import RealismVerdict, apply_verdict
    from tests.conftest import make_trajectory_item

    base = {"aspirationRealismScore": 46, "suggestedNearTermTargets": []}
    items = [
        make_trajectory_item(
            trajectory_id="traj_senior_em",
            title="SDE to Senior Engineering Manager",
            start_title="SDE-1",
            target_title="Senior Engineering Manager",
            # Deliberately not the level "Engineering Manager" resolves to, so
            # the target_level_id leg also does not falsely match.
            target_level_id="lvl_senior_engineering_manager",
        )
    ]
    verdict = RealismVerdict(
        realistic=False,
        typical_months_min=120,
        typical_months_max=180,
        nearer_role="Engineering Manager",
        nearer_role_months_min=24,
        nearer_role_months_max=36,
        confidence="high",
    )
    profile = ProfileFields(current_role="SDE-1", target_role="Chief Technology Officer")
    settings = Settings(llm_chat_provider="mock")

    out = apply_verdict(base, verdict, profile=profile, settings=settings, catalog_items=items)
    assert out["suggestedNearTermTargets"][0]["catalogTrajectoryId"] is None
