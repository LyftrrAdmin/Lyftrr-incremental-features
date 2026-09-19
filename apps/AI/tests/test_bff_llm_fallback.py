"""Tests for BFF LLM catalog fallback."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from app.services.bff_trajectory_catalog import (
    MergedRetrieval,
    ProfileFields,
    generate_path_cards_for_profile,
)
from tests.conftest import FakeAsyncConn, FakePool, make_trajectory_item


def _default_settings() -> SimpleNamespace:
    return SimpleNamespace(
        trajectory_bff_llm_fallback=True,
        trajectory_bff_min_rank=40.0,
        trajectory_bff_min_profile_fit=60.0,
        trajectory_bff_fallback_on_unknown_target=True,
        trajectory_max_target_overshoot_levels=1,
        trajectory_overshoot_penalty_per_level=12.0,
        # Three-leg match score. This namespace stands in for the whole
        # Settings object, so every knob the scorer reads has to be here or the
        # gate tests fail on AttributeError rather than on their own subject.
        trajectory_identity_weight=0.5,
        trajectory_readiness_weight=0.3,
        # No trajectory_fit_weight: fit is a within-tier ordering signal, not a
        # blended term. A stub carrying one would let the setting come back.
        trajectory_identity_overshoot_step=35.0,
        trajectory_identity_undershoot_step=25.0,
        trajectory_identity_wrong_track_score=20.0,
        trajectory_identity_start_above_penalty=20.0,
        trajectory_identity_start_offtrack_penalty=15.0,
        trajectory_identity_min_carded=65.0,
    )


def _merged(items: list) -> MergedRetrieval:
    """Retrieval result with no rejected near misses (the common test case)."""
    return MergedRetrieval(items=items, near_miss_titles=[])


@pytest.mark.asyncio
async def test_empty_retrieval_triggers_llm_fallback() -> None:
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Staff Engineer",
        industry="Technology",
    )
    generated = make_trajectory_item(
        trajectory_id="traj_gen_abc",
        title="SDE-1 to Staff Engineer",
        start_title="Software Engineer I",
        target_title="Staff Engineer",
        document={"is_generated": True, "profile_fingerprint": "fp"},
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths_with_context",
        new=AsyncMock(return_value=_merged([])),
    ), patch(
        "app.services.bff_trajectory_catalog.get_pool",
        new=AsyncMock(return_value=FakePool(FakeAsyncConn())),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(return_value=generated),
    ), patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        out = await generate_path_cards_for_profile(profile)

    assert len(out) == 1
    assert out[0]["catalogTrajectoryId"] == "traj_gen_abc"


@pytest.mark.asyncio
async def test_low_profile_fit_triggers_llm_fallback() -> None:
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Staff Engineer",
        industry="Technology",
    )
    weak_hit = make_trajectory_item(
        trajectory_id="traj_weak",
        title="Unrelated path",
        start_title="Accountant",
        target_title="Designer",
        rank=80.0,
    )
    generated = make_trajectory_item(
        trajectory_id="traj_gen_fit",
        title="SDE-1 to Staff Engineer",
        start_title="SDE-1",
        target_title="Staff Engineer",
        document={"is_generated": True},
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths_with_context",
        new=AsyncMock(return_value=_merged([(weak_hit, 45.0)])),
    ), patch(
        "app.services.bff_trajectory_catalog.get_pool",
        new=AsyncMock(return_value=FakePool(FakeAsyncConn())),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(return_value=generated),
    ) as mock_ensure, patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        out = await generate_path_cards_for_profile(profile)

    mock_ensure.assert_called_once()
    assert out[0]["catalogTrajectoryId"] == "traj_gen_fit"
    assert out[0]["matchScorePct"] == 100
    assert all(card["catalogTrajectoryId"] != "traj_weak" for card in out)


@pytest.mark.asyncio
async def test_unknown_target_triggers_llm_fallback_with_retrieval_hits() -> None:
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Chief Quantum Strategist",
        industry="Technology",
    )
    hit = make_trajectory_item(
        trajectory_id="traj_hit",
        title="Generic path",
        rank=90.0,
    )
    generated = make_trajectory_item(
        trajectory_id="traj_gen_unknown",
        title="SDE-1 to Chief Quantum Strategist",
        document={"is_generated": True},
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths_with_context",
        new=AsyncMock(return_value=_merged([(hit, 90.0)])),
    ), patch(
        "app.services.bff_retrieval_gate.resolve_profile_roles",
    ) as mock_roles, patch(
        "app.services.bff_trajectory_catalog.get_pool",
        new=AsyncMock(return_value=FakePool(FakeAsyncConn())),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(return_value=generated),
    ) as mock_ensure, patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        mock_roles.return_value = SimpleNamespace(start=object(), target=None)
        out = await generate_path_cards_for_profile(profile)

    mock_ensure.assert_called_once()
    assert out[0]["catalogTrajectoryId"] == "traj_gen_unknown"


@pytest.mark.asyncio
async def test_low_rank_triggers_llm_fallback() -> None:
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Staff Engineer",
    )
    weak_rank = make_trajectory_item(
        trajectory_id="traj_low_rank",
        title="Staff path",
        start_title="SDE-1",
        target_title="Staff Engineer",
        rank=25.0,
    )
    generated = make_trajectory_item(
        trajectory_id="traj_gen_rank",
        title="Generated",
        document={"is_generated": True},
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths_with_context",
        new=AsyncMock(return_value=_merged([(weak_rank, 85.0)])),
    ), patch(
        "app.services.bff_trajectory_catalog.get_pool",
        new=AsyncMock(return_value=FakePool(FakeAsyncConn())),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(return_value=generated),
    ) as mock_ensure, patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        out = await generate_path_cards_for_profile(profile)

    mock_ensure.assert_called_once()
    assert out[0]["catalogTrajectoryId"] == "traj_gen_rank"


@pytest.mark.asyncio
async def test_unknown_target_llm_failure_uses_profile_stub_not_catalog_slice() -> None:
    profile = ProfileFields(
        current_role="Senior Software Engineer",
        target_role="Chief Financial Officer",
        industry="Information Technology",
    )
    hit = make_trajectory_item(
        trajectory_id="traj_hit",
        title="Senior Software Engineer to Staff Engineer",
        rank=90.0,
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths_with_context",
        new=AsyncMock(return_value=_merged([(hit, 90.0)])),
    ), patch(
        "app.services.bff_retrieval_gate.resolve_profile_roles",
    ) as mock_roles, patch(
        "app.services.bff_trajectory_catalog.get_pool",
        new=AsyncMock(return_value=FakePool(FakeAsyncConn())),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(side_effect=RuntimeError("persist failed")),
    ), patch(
        "app.services.bff_trajectory_catalog.paths_from_catalog_slice",
        new=AsyncMock(),
    ) as mock_slice, patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        mock_roles.return_value = SimpleNamespace(start=object(), target=None)
        out = await generate_path_cards_for_profile(profile)

    mock_slice.assert_not_called()
    assert len(out) >= 1
    assert "Chief Financial Officer" in out[0]["pathName"]


@pytest.mark.asyncio
async def test_sufficient_retrieval_returns_catalog_without_llm() -> None:
    profile = ProfileFields(
        current_role="SDE-1",
        target_role="Staff Engineer",
    )
    good = make_trajectory_item(
        trajectory_id="traj_good",
        title="SDE-1 to Staff Engineer",
        start_title="SDE-1",
        target_title="Staff Engineer",
        rank=80.0,
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths_with_context",
        new=AsyncMock(return_value=_merged([(good, 85.0)])),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(),
    ) as mock_ensure, patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        out = await generate_path_cards_for_profile(profile)

    mock_ensure.assert_not_called()
    assert out[0]["catalogTrajectoryId"] == "traj_good"


@pytest.mark.asyncio
async def test_existing_catalog_match_is_actually_reused_not_dropped() -> None:
    """Regression test for a bug where finding an existing catalog row that
    already matches the stated current->target pair (logged as
    "bff.paths.reused_existing_catalog_match") set want_requested = False but
    never put that match into `requested` -- so `requested` stayed empty,
    `if requested:` fell through, and the code degraded all the way to
    stub_paths_from_profile(), which never sets catalogTrajectoryId. Any path
    chosen from that stub then fails permanently in the generate_milestones
    job (no catalog row to build a roadmap from), with no way to retry into
    success. Finding an existing match is the GOOD, common case and must
    produce real, selectable cards -- not the worst-case stub."""
    profile = ProfileFields(
        current_role="Data Analyst",
        target_role="Chief Executive Officer",
        movement_type="switch_careers",
    )
    existing = make_trajectory_item(
        trajectory_id="traj_gen_existing_ceo",
        title="Data Analyst to Chief Executive Officer",
        start_title="Data Analyst",
        target_title="Chief Executive Officer",
        rank=90.0,
        document={"is_generated": True},
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths_with_context",
        new=AsyncMock(return_value=_merged([(existing, 95.0)])),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(),
    ) as mock_ensure, patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        out = await generate_path_cards_for_profile(profile)

    # The LLM must never be called -- an existing match was found and should
    # be reused as-is.
    mock_ensure.assert_not_called()
    assert len(out) >= 1
    # Every returned card must carry a real catalogTrajectoryId. The old
    # buggy behavior fell through to stub_paths_from_profile(), whose cards
    # have catalogTrajectoryId absent/None -- that's exactly what this test
    # guards against.
    for card in out:
        assert card.get("catalogTrajectoryId"), (
            f"card {card.get('pathName')!r} has no catalogTrajectoryId -- "
            "this is the stub fallback dead end, not a real reused match"
        )
    assert any(card.get("catalogTrajectoryId") == "traj_gen_existing_ceo" for card in out)


@pytest.mark.asyncio
async def test_switch_careers_mixes_requested_ai_path_with_catalog() -> None:
    profile = ProfileFields(
        current_role="Software Development Engineer",
        target_role="Chief Financial Officer",
        movement_type="switch_careers",
    )
    curated = make_trajectory_item(
        trajectory_id="traj_em",
        title="SDE to Engineering Team Lead",
        start_title="SDE",
        target_title="Engineering Team Lead",
        rank=80.0,
        document={"source_attribution": ["Expert review"]},
    )
    generated = make_trajectory_item(
        trajectory_id="traj_gen_cfo",
        title="SDE to Chief Financial Officer",
        start_title="SDE",
        target_title="Chief Financial Officer",
        document={
            "source_attribution": ["AI-generated on demand"],
            "is_generated": True,
            "difficulty": "challenging",
            "target_role": {
                "salary_range_inr": {"tier_2": {"min": 4_000_000, "max": 8_000_000}},
            },
        },
    )

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths_with_context",
        new=AsyncMock(return_value=_merged([(curated, 85.0)])),
    ), patch(
        "app.services.bff_trajectory_catalog.get_pool",
        new=AsyncMock(return_value=FakePool(FakeAsyncConn())),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=AsyncMock(return_value=generated),
    ) as mock_ensure, patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        out = await generate_path_cards_for_profile(profile)

    mock_ensure.assert_called_once()
    assert out[0]["catalogTrajectoryId"] == "traj_gen_cfo"
    assert out[0]["matchScorePct"] == 100
    assert out[0]["source"] == "ai"
    assert any(card["catalogTrajectoryId"] == "traj_em" for card in out)


# ---------------------------------------------------------------------------
# level_distance must come from seniority, never from synthesis insertion order
# ---------------------------------------------------------------------------


def _synth_level(level_id: str, ordinal: int, seniority_rank, title: str):
    from app.services.taxonomy.types import LevelRecord, TrackRecord

    track = TrackRecord(
        track_id="synth_marketing",
        display_name="Marketing",
        function="Marketing",
        is_synthetic=True,
    )
    return LevelRecord(
        level_id=level_id,
        track_id="synth_marketing",
        ordinal=ordinal,
        canonical_title=title,
        track=track,
        is_synthetic=True,
        seniority_rank=seniority_rank,
    )


async def _capture_fallback_ctx(start, target):
    """Run _try_llm_catalog_fallback and return the ProfileFallbackContext built."""
    from app.services.bff_trajectory_catalog import _try_llm_catalog_fallback
    from app.services.taxonomy.types import ResolvedRoles

    profile = ProfileFields(
        current_role="Marketing Analyst",
        target_role="Marketing Manager",
        industry="Marketing",
    )
    generated = make_trajectory_item(
        trajectory_id="traj_gen_md",
        title="Marketing Analyst to Marketing Manager",
        start_title="Marketing Analyst",
        target_title="Marketing Manager",
        document={"is_generated": True},
    )
    seen = {}

    async def _ensure(_conn, _q, *, profile_ctx, force_regenerate=False):
        seen["ctx"] = profile_ctx
        return generated

    with patch(
        "app.services.bff_trajectory_catalog.resolve_roles_for_profile",
        return_value=ResolvedRoles(start=start, target=target),
    ), patch(
        "app.services.bff_trajectory_catalog.get_pool",
        new=AsyncMock(return_value=FakePool(FakeAsyncConn())),
    ), patch(
        "app.services.bff_trajectory_catalog.ensure_catalog_entry_for_query",
        new=_ensure,
    ), patch(
        "app.services.bff_trajectory_catalog.get_settings",
        return_value=_default_settings(),
    ):
        await _try_llm_catalog_fallback(profile, near_miss_titles=None)

    return seen["ctx"]


@pytest.mark.asyncio
async def test_level_distance_uses_seniority_not_synthesis_ordinal() -> None:
    """`ordinal` is an allocation counter on a synthesized ladder.

    Here it deliberately contradicts seniority: analyst holds ordinal 3 and
    manager ordinal 2, so an ordinal-based distance reads 1 -- but their true
    seniority ranks are 2 and 5, a distance of 3. The distance goes straight
    into the generation prompt and sizes the card's stages and timeline, so
    reading ordinal fabricates both.
    """
    analyst = _synth_level("synth_marketing.analyst", 3, 2, "Marketing Analyst")
    manager = _synth_level("synth_marketing.manager", 2, 5, "Marketing Manager")
    ctx = await _capture_fallback_ctx(analyst, manager)
    assert ctx.level_distance == 3


@pytest.mark.asyncio
async def test_level_distance_is_none_when_seniority_is_unknown() -> None:
    """Unknown seniority must yield None, never a substituted number.

    trajectory_generation omits the prompt line entirely for None, which is
    the honest outcome -- a fabricated distance is worse than no distance.
    """
    analyst = _synth_level("synth_marketing.analyst", 3, None, "Marketing Analyst")
    manager = _synth_level("synth_marketing.manager", 2, 5, "Marketing Manager")
    assert await _capture_fallback_ctx(analyst, manager) is not None
    ctx = await _capture_fallback_ctx(analyst, manager)
    assert ctx.level_distance is None


@pytest.mark.asyncio
async def test_generation_prompt_omits_level_distance_when_none() -> None:
    """None must not render a misleading prompt line."""
    from app.services.trajectory_catalog_fallback import ProfileFallbackContext
    from app.services.trajectory_generation import _profile_prompt

    def _prompt(level_distance):
        return _profile_prompt(
            ProfileFallbackContext(
                current_role="Marketing Analyst",
                target_role="Marketing Manager",
                level_distance=level_distance,
            )
        )

    assert "Level distance" not in _prompt(None)
    assert "Level distance between current and target role: 3" in _prompt(3)
