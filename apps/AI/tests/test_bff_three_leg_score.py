"""The three-leg match score: identity, readiness, fit.

``matchScorePct`` is shown to the Riser as a percentage ("{n}% Profile Fit",
"{n}% match"), but it was derived as a ranking key. Its dominant term was
``rapidfuzz.WRatio`` over job titles, which scores

    marketing manager vs head of marketing        65.8
    marketing manager vs chief marketing officer  65.8

identically -- a one-rung overshoot and a four-rung overshoot indistinguishable
-- and floors near 47 for a completely unrelated role. It supplied most of the
score's magnitude and none of its discrimination, so a path nobody asked for
presented as a 70% match.

These tests pin the replacement: an identity leg computed from taxonomy level
relationships (which CAN reach 20), the existing readiness leg, and the vector
similarity that was already being computed on every request and thrown away.
"""

from __future__ import annotations

from typing import Any, List
from unittest.mock import AsyncMock, patch

import pytest

from app.services import bff_trajectory_catalog as bff
from app.services.bff_trajectory_catalog import (
    ProfileFields,
    blend_fit_legs,
    build_profile_fit_query,
    build_profile_search_query,
    score_generated_path_fit,
    score_trajectory_dual_fit,
    score_trajectory_identity,
)
from app.services.movement_classify import filter_vertical
from app.services.taxonomy.types import LevelRecord, TrackRecord
from tests.conftest import FakeAsyncConn, FakePool, make_trajectory_item

# --- a marketing ladder, explicit ------------------------------------------
#
# Built rather than resolved: the curated taxonomy has no ladder deep enough to
# express a two-rung overshoot on the management side, and the identity leg's
# whole job is to distinguish rungs. ``ordinal`` is deliberately flat so that
# anything reading it instead of ``seniority_rank`` fails here.

_MARKETING = TrackRecord(
    track_id="marketing", display_name="Marketing", function="Marketing"
)
_FINANCE = TrackRecord(track_id="finance", display_name="Finance", function="Finance")


def _level(level_id: str, rank: int | None, title: str, track: TrackRecord = _MARKETING):
    return LevelRecord(
        level_id=level_id,
        track_id=track.track_id,
        ordinal=1,
        canonical_title=title,
        track=track,
        seniority_rank=rank,
    )


ASSOCIATE = _level("marketing.associate", 1, "Marketing Associate")
ANALYST = _level("marketing.analyst", 2, "Marketing Analyst")
MANAGER = _level("marketing.manager", 3, "Marketing Manager")
HEAD = _level("marketing.head", 4, "Head of Marketing")
CMO = _level("marketing.cmo", 5, "Chief Marketing Officer")
FIN_MANAGER = _level("finance.manager", 3, "Finance Manager", _FINANCE)
FIN_ANALYST = _level("finance.analyst", 2, "Finance Analyst", _FINANCE)
UNRANKED = _level("marketing.growth_lead", None, "Growth Lead")

# The global 1-8 seniority band, one track, every rung populated. The marketing
# ladder above stops at 5 and cannot express the distances the re-based scale
# now admits (an Engineering Manager at 4 against a CTO ask at 8), which is
# exactly where the identity constants were miscalibrated.
_ENGINEERING = TrackRecord(
    track_id="engineering", display_name="Engineering", function="Engineering"
)
SDE1 = _level("eng.sde1", 1, "Junior Software Engineer", _ENGINEERING)
SDE2 = _level("eng.sde2", 2, "Software Engineer", _ENGINEERING)
SENIOR = _level("eng.senior", 3, "Senior Software Engineer", _ENGINEERING)
STAFF = _level("eng.staff", 4, "Staff Software Engineer", _ENGINEERING)
EM = _level("eng.em", 4, "Engineering Manager", _ENGINEERING)
PRINCIPAL = _level("eng.principal", 5, "Principal Engineer", _ENGINEERING)
DIRECTOR = _level("eng.director", 6, "Director of Engineering", _ENGINEERING)
VP_ENG = _level("eng.vp", 7, "VP of Engineering", _ENGINEERING)
CTO = _level("eng.cto", 8, "Chief Technology Officer", _ENGINEERING)

_LADDER = {
    lv.level_id: lv
    for lv in (
        ASSOCIATE,
        ANALYST,
        MANAGER,
        HEAD,
        CMO,
        FIN_MANAGER,
        FIN_ANALYST,
        UNRANKED,
        SDE1,
        SDE2,
        SENIOR,
        STAFF,
        EM,
        PRINCIPAL,
        DIRECTOR,
        VP_ENG,
        CTO,
    )
}


def _row(tid: str, *, start: str | None, target: str | None, **kw):
    return make_trajectory_item(
        trajectory_id=tid,
        title=kw.pop("title", f"{start} to {target}"),
        start_title=kw.pop("start_title", None),
        target_title=kw.pop("target_title", None),
        start_level_id=start,
        target_level_id=target,
        **kw,
    )


def _identity(item, *, start=ANALYST, target=MANAGER) -> float | None:
    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: _LADDER.get(lid),
    ):
        return score_trajectory_identity(item, start_level=start, target_level=target)


def _profile(**kw) -> ProfileFields:
    base = dict(
        current_role="Marketing Analyst",
        target_role="Marketing Manager",
        years_experience=3,
        skills=("data_analysis", "excel", "communication"),
        industry="Marketing",
        target_timeline="2 years",
    )
    base.update(kw)
    return ProfileFields(**base)


# --- identity leg: the target relationship ----------------------------------


def test_identity_is_100_for_the_exact_transition() -> None:
    assert _identity(
        _row("t", start="marketing.analyst", target="marketing.manager")
    ) == pytest.approx(100.0)


def test_identity_decays_per_rung_of_overshoot() -> None:
    """The defect in one assertion: WRatio scored these two identically."""
    one_up = _identity(_row("t", start="marketing.analyst", target="marketing.head"))
    two_up = _identity(_row("t", start="marketing.analyst", target="marketing.cmo"))
    step = float(bff.get_settings().trajectory_identity_overshoot_step)
    assert one_up == pytest.approx(100.0 - step)
    assert two_up == pytest.approx(100.0 - 2 * step)
    assert one_up > two_up


def test_identity_decays_per_rung_of_undershoot() -> None:
    """Stopping short is a partial answer; it is not the same defect as
    overshooting, and it is charged a smaller step."""
    s = bff.get_settings()
    short = _identity(_row("t", start="marketing.associate", target="marketing.analyst"))
    assert short == pytest.approx(100.0 - float(s.trajectory_identity_undershoot_step))
    assert float(s.trajectory_identity_undershoot_step) < float(
        s.trajectory_identity_overshoot_step
    )


def test_undershoot_on_the_eight_band_reads_as_a_stepping_stone_not_a_zero() -> None:
    """The constants must be calibrated to the range they are applied to.

    ``seniority_rank`` was re-based from a track-local 1-4 onto a global 1-8
    band (1 entry ... 8 C-level) in 1cb7930 / a4b80f4; the identity constants
    that CONSUME that scale were chosen when four rungs was the whole ladder.
    At the old 25/rung an Engineering Manager (4) against a CTO ask (8) cost
    100 points and scored 0 -- the system displayed the very role its own
    reality check had just recommended as a 0% match.

    A candidate several rungs below the ask is a legitimate stepping stone. It
    must read as LOWER than the ask, never as a non-answer.
    """
    em_vs_cto = _identity(
        _row("t", start="eng.sde1", target="eng.em"), start=SDE1, target=CTO
    )
    ssw_vs_principal = _identity(
        _row("t", start="eng.sde1", target="eng.senior"), start=SDE1, target=PRINCIPAL
    )
    staff_vs_director = _identity(
        _row("t", start="eng.sde1", target="eng.staff"), start=SDE1, target=DIRECTOR
    )
    assert em_vs_cto == pytest.approx(60.0)
    assert ssw_vs_principal == pytest.approx(80.0)
    assert staff_vs_director == pytest.approx(80.0)


def test_the_deepest_possible_undershoot_still_beats_an_off_track_role() -> None:
    """The 8-band's widest undershoot is 7 rungs (entry vs C-level). Even that
    candidate is ON the ladder the Riser asked about, so it must not fall below
    ``trajectory_identity_wrong_track_score`` -- the value reserved for a role
    on a different track entirely. This is what bounds the undershoot step from
    above: step * 7 must stay under 100 - wrong_track_score."""
    s = bff.get_settings()
    deepest = _identity(
        _row("t", start="eng.sde1", target="eng.sde1"), start=SDE1, target=CTO
    )
    assert deepest == pytest.approx(30.0)
    assert deepest > float(s.trajectory_identity_wrong_track_score)
    assert 7 * float(s.trajectory_identity_undershoot_step) < 100.0 - float(
        s.trajectory_identity_wrong_track_score
    )


def test_a_far_overshoot_on_the_same_track_never_falls_under_the_off_track_floor() -> None:
    """The same miscalibration, on the other side of the ask.

    At 35 a rung, a four-rung overshoot (a CTO row answering an Engineering
    Manager ask) costs 140 and clamps to ZERO -- scoring a role on the Riser's
    own ladder BELOW a role in an unrelated function, which is never true. On
    the old track-local 1-4 scale the widest overshoot was three rungs and this
    barely bit; on the 1-8 band it is reachable in the ordinary case.

    Being on the asked-for track is itself evidence. It cannot be worth less
    than being off it. The floor does NOT disturb the filter invariant below:
    the first REJECTED rung (two above) still scores 30, well under the
    ``identity_min_carded`` floor of 65.
    """
    s = bff.get_settings()
    floor = float(s.trajectory_identity_wrong_track_score)
    far_over = _identity(
        _row("t", start="eng.sde1", target="eng.cto"), start=SDE1, target=EM
    )
    off_track = _identity(
        _row("t", start="marketing.analyst", target="finance.manager")
    )
    assert far_over == pytest.approx(floor)
    assert far_over >= off_track
    two_over = _identity(
        _row("t", start="eng.sde1", target="eng.director"), start=SDE1, target=STAFF
    )
    assert two_over == pytest.approx(30.0)
    assert two_over < float(s.trajectory_identity_min_carded)


def test_identity_reaches_a_genuinely_low_value_off_track() -> None:
    """The floor WRatio could never reach: an unrelated destination at ~47."""
    wrong = _identity(_row("t", start="marketing.analyst", target="finance.manager"))
    assert wrong == pytest.approx(
        float(bff.get_settings().trajectory_identity_wrong_track_score)
    )
    assert wrong <= 25.0


def test_identity_treats_a_same_rung_sibling_as_the_ask() -> None:
    """Same track, same seniority, different level id -- still the ask."""
    sibling = _level("marketing.brand_manager", 3, "Brand Manager")
    ladder = dict(_LADDER, **{sibling.level_id: sibling})
    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: ladder.get(lid),
    ):
        got = score_trajectory_identity(
            _row("t", start="marketing.analyst", target="marketing.brand_manager"),
            start_level=ANALYST,
            target_level=MANAGER,
        )
    assert got == pytest.approx(100.0)


# --- identity leg: the start relationship (a capped modifier) ----------------


def test_identity_start_below_the_riser_is_free() -> None:
    """They have already walked that stretch; the path is still walkable."""
    assert _identity(
        _row("t", start="marketing.associate", target="marketing.manager")
    ) == pytest.approx(100.0)


def test_identity_penalises_a_start_above_the_riser() -> None:
    """A path that begins above them cannot be joined at the beginning."""
    got = _identity(_row("t", start="marketing.head", target="marketing.manager"))
    assert got == pytest.approx(
        100.0 - float(bff.get_settings().trajectory_identity_start_above_penalty)
    )


def test_identity_penalises_an_off_track_start() -> None:
    got = _identity(_row("t", start="finance.analyst", target="marketing.manager"))
    assert got == pytest.approx(
        100.0 - float(bff.get_settings().trajectory_identity_start_offtrack_penalty)
    )


def test_identity_start_modifier_cannot_drive_the_leg_negative() -> None:
    off_track_both = _identity(
        _row("t", start="finance.analyst", target="finance.manager")
    )
    assert off_track_both is not None and off_track_both >= 0.0


# --- identity leg: when it must decline to answer ----------------------------


def test_identity_is_none_when_the_row_has_no_resolvable_target() -> None:
    """Missing evidence, not a wrong track -- an un-backfilled row must not be
    punished for the backfill's incompleteness. The caller falls back to the
    title-free WRatio base."""
    row = make_trajectory_item(
        trajectory_id="t",
        title="Marketing Analyst to Marketing Manager",
        start_title="Marketing Analyst",
        target_title="Marketing Manager",
    )
    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: None,
    ), patch(
        "app.services.movement_classify.lookup_level",
        side_effect=lambda title: None,
    ):
        assert (
            score_trajectory_identity(row, start_level=ANALYST, target_level=MANAGER)
            is None
        )


def test_identity_is_none_when_the_riser_target_is_unresolved() -> None:
    assert (
        _identity(
            _row("t", start="marketing.analyst", target="marketing.manager"),
            target=None,
        )
        is None
    )


def test_identity_is_none_when_same_track_seniority_is_unknown() -> None:
    """Same ladder but no rung to compare: fall back rather than guess."""
    assert (
        _identity(_row("t", start="marketing.analyst", target="marketing.growth_lead"))
        is None
    )


# --- the invariant that couples the filter bound to the identity decay -------


def test_carded_candidates_never_fall_below_the_identity_floor() -> None:
    """Every candidate the filter ADMITS scores at or above
    ``identity_min_carded``; the first rung it REJECTS scores below it.

    This is the coupling between ``trajectory_max_target_overshoot_levels`` and
    ``trajectory_identity_overshoot_step``, asserted rather than assumed. Two
    product rules meet here and neither may be broken silently:

      * a legitimately shortlisted near-match (a "Senior Marketing Manager" row
        for a "Marketing Manager" ask) must NOT read as terrible -- it is a
        reasonable option;
      * nothing that reads as a poor match should have been carded at all.

    Raise the overshoot window without lowering the step and this goes red,
    which is the point: the lower identity bands (two-rung, wrong-track) are
    unreachable through the normal path by construction, and exist only for the
    unresolved-level fallback and for diagnostics.
    """
    s = bff.get_settings()
    floor = float(s.trajectory_identity_min_carded)
    window = int(s.trajectory_max_target_overshoot_levels)
    rungs = [MANAGER, HEAD, CMO]  # 0, 1 and 2 rungs above the ask

    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: _LADDER.get(lid),
    ):
        for overshoot, level in enumerate(rungs):
            row = _row(f"t{overshoot}", start="marketing.analyst", target=level.level_id)
            identity = score_trajectory_identity(
                row, start_level=ANALYST, target_level=MANAGER
            )
            admitted = bool(filter_vertical([row], ANALYST, MANAGER))
            assert identity is not None
            if overshoot <= window:
                assert admitted, f"{overshoot} rungs up should be carded"
                assert identity >= floor, (
                    f"{overshoot} rungs up is carded but scores {identity} "
                    f"below the {floor} floor -- a shortlisted near-match "
                    f"must not read as a bad match"
                )
            else:
                assert not admitted, f"{overshoot} rungs up should be rejected"
                assert identity < floor, (
                    f"{overshoot} rungs up scores {identity}, at or above the "
                    f"{floor} floor, yet the filter rejects it -- the bound and "
                    f"the decay have drifted apart"
                )


# --- the blend ---------------------------------------------------------------


def test_absent_legs_drop_out_and_the_rest_renormalise() -> None:
    """An absent leg is absence of evidence, never evidence of a poor fit."""
    assert blend_fit_legs(80.0, None) == pytest.approx(80.0)
    assert blend_fit_legs(None, 40.0) == pytest.approx(40.0)
    assert blend_fit_legs(None, None) == 0.0


def test_blend_is_the_weighted_average_of_identity_and_readiness_only() -> None:
    s = bff.get_settings()
    wi = float(s.trajectory_identity_weight)
    wr = float(s.trajectory_readiness_weight)
    assert blend_fit_legs(100.0, 60.0) == pytest.approx(
        (100.0 * wi + 60.0 * wr) / (wi + wr)
    )


def test_the_blend_has_no_fit_term_at_all() -> None:
    """The fit leg is fit-WITHIN-identity; blending it globally is a category
    error, and a measured one (spec §2.4: dropping it widened the displayed
    manager/head separation from 25.5 to 30.6). There must be no weight for it
    to be reintroduced through."""
    s = bff.get_settings()
    assert not hasattr(s, "trajectory_fit_weight")
    # The blend takes two legs. Handing it a third is a TypeError, not a
    # silently-ignored argument.
    with pytest.raises(TypeError):
        blend_fit_legs(100.0, 60.0, 80.0)  # type: ignore[call-arg]


def test_blend_weights_are_configurable(monkeypatch: pytest.MonkeyPatch) -> None:
    s = bff.get_settings()
    monkeypatch.setattr(s, "trajectory_identity_weight", 1.0, raising=False)
    monkeypatch.setattr(s, "trajectory_readiness_weight", 1.0, raising=False)
    assert blend_fit_legs(100.0, 60.0) == pytest.approx(80.0)


def test_blend_clamped_to_unit_scale() -> None:
    assert blend_fit_legs(200.0, 200.0) == 100.0
    assert blend_fit_legs(-50.0, -50.0) == 0.0


# --- the fit query is title-free ---------------------------------------------


def test_fit_query_excludes_role_titles() -> None:
    """Titles are the identity leg's business.

    Including them here flattens cosine similarity across every candidate for
    the same transition, which is precisely the set the fit leg exists to
    separate (design D7).
    """
    profile = _profile(
        career_ambition="lead a performance marketing team",
        current_role="Marketing Analyst",
        target_role="Marketing Manager",
    )
    q = build_profile_fit_query(profile).lower()
    assert "analyst" not in q
    assert "manager" not in q
    assert "marketing analyst" not in q
    # ...while the retrieval query, which is a different question, still has them.
    assert "marketing analyst" in build_profile_search_query(profile).lower()
    # What it keeps is what actually separates two routes to the same title.
    assert "performance marketing" in q
    assert "data_analysis" in q
    assert "2 years" in q


def test_fit_query_is_empty_when_there_is_nothing_but_titles() -> None:
    """Nothing worth embedding: the caller skips the leg rather than embedding
    a near-empty string and reading noise off it."""
    bare = ProfileFields(current_role="Marketing Analyst", target_role="Marketing Manager")
    assert build_profile_fit_query(bare) == ""


# --- one round trip -----------------------------------------------------------


class RecordingEmbeddingProvider:
    """Deterministic, and counts round trips."""

    def __init__(self, dimension: int = 8) -> None:
        self.batches: List[List[str]] = []
        self.dimension = dimension

    async def embed(self, texts: List[str]) -> List[List[float]]:
        self.batches.append(list(texts))
        return [[float(len(t) % 7) / 7.0] * self.dimension for t in texts]


@pytest.fixture
def real_embeddings(monkeypatch: pytest.MonkeyPatch) -> RecordingEmbeddingProvider:
    provider = RecordingEmbeddingProvider()
    monkeypatch.setattr(
        bff.get_settings(), "llm_embedding_provider", "vertex", raising=False
    )
    monkeypatch.setattr(bff, "get_embedding_provider", lambda: provider)
    return provider


@pytest.mark.asyncio
async def test_both_queries_are_embedded_in_one_batched_call(
    real_embeddings: RecordingEmbeddingProvider,
) -> None:
    """The fit leg adds a vector, not a request."""
    vectors = await bff._embed_query_vectors(["retrieval query", "fit query"])
    assert len(real_embeddings.batches) == 1
    assert real_embeddings.batches[0] == ["retrieval query", "fit query"]
    assert vectors[0] is not None and vectors[1] is not None


@pytest.mark.asyncio
async def test_batched_embed_is_positional_and_skips_empty_queries(
    real_embeddings: RecordingEmbeddingProvider,
) -> None:
    """An empty fit query must not shift the retrieval vector's slot."""
    vectors = await bff._embed_query_vectors(["retrieval query", ""])
    assert real_embeddings.batches == [["retrieval query"]]
    assert vectors[0] is not None
    assert vectors[1] is None


@pytest.mark.asyncio
async def test_batched_embed_degrades_to_none_rather_than_raising(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A missing vector switches a leg off; it must never fail the page."""

    class Exploding:
        async def embed(self, texts: List[str]) -> List[List[float]]:
            raise RuntimeError("provider down")

    monkeypatch.setattr(
        bff.get_settings(), "llm_embedding_provider", "vertex", raising=False
    )
    monkeypatch.setattr(bff, "get_embedding_provider", lambda: Exploding())
    assert await bff._embed_query_vectors(["a", "b"]) == [None, None]


@pytest.mark.asyncio
async def test_retrieval_embeds_retrieval_and_fit_queries_together(
    real_embeddings: RecordingEmbeddingProvider,
) -> None:
    """End to end: exactly one embed call, carrying both queries, and the fit
    query carries no role titles into it."""
    profile = _profile(career_ambition="run performance marketing")
    row = _row(
        "traj_manager",
        start="marketing.analyst",
        target="marketing.manager",
        rank=80.0,
    )

    async def fake_search(conn: Any, **kwargs: Any):
        return kwargs.get("q", ""), [row], []

    with patch(
        "app.services.bff_trajectory_catalog.get_pool",
        return_value=FakePool(FakeAsyncConn()),
    ), patch(
        "app.services.bff_trajectory_catalog.fetch_trajectory_search",
        new=AsyncMock(side_effect=fake_search),
    ), patch(
        "app.services.bff_trajectory_catalog.fetch_nearest_trajectory_ids_by_embedding",
        new=AsyncMock(return_value=[]),
    ), patch(
        "app.services.bff_trajectory_catalog.fetch_trajectory_similarity_by_ids",
        new=AsyncMock(return_value={"traj_manager": 90.0}),
    ):
        await bff.retrieve_merged_paths_with_context(profile)

    assert len(real_embeddings.batches) == 1, "the fit leg must not cost a request"
    retrieval_q, fit_q = real_embeddings.batches[0]
    assert "Marketing Analyst" in retrieval_q
    assert "analyst" not in fit_q.lower()
    assert "manager" not in fit_q.lower()


@pytest.mark.asyncio
async def test_fit_leg_reaches_the_score_and_moves_it(
    real_embeddings: RecordingEmbeddingProvider,
) -> None:
    """The vector was computed on every request and never scored. Now it ORDERS.

    Two rows describing the SAME transition -- same tier, identical identity
    leg, identical readiness leg -- separated only by their stored embedding.
    ``combined_fit`` therefore TIES by construction, and fit is the only thing
    that can order them. That is exactly the case the leg exists for, and the
    only case in which it is allowed to act.
    """
    profile = _profile()
    rows = [
        _row("traj_brand", start="marketing.analyst", target="marketing.manager", rank=80.0),
        _row("traj_perf", start="marketing.analyst", target="marketing.manager", rank=80.0),
    ]

    async def fake_search(conn: Any, **kwargs: Any):
        return kwargs.get("q", ""), rows, []

    with patch(
        "app.services.bff_trajectory_catalog.get_pool",
        return_value=FakePool(FakeAsyncConn()),
    ), patch(
        "app.services.bff_trajectory_catalog.fetch_trajectory_search",
        new=AsyncMock(side_effect=fake_search),
    ), patch(
        "app.services.bff_trajectory_catalog.fetch_nearest_trajectory_ids_by_embedding",
        new=AsyncMock(return_value=[]),
    ), patch(
        "app.services.bff_trajectory_catalog.fetch_trajectory_similarity_by_ids",
        new=AsyncMock(return_value={"traj_perf": 95.0, "traj_brand": 10.0}),
    ), patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: _LADDER.get(lid),
    ):
        result = await bff.retrieve_merged_paths_with_context(profile)

    scores = {item.trajectory_id: score for item, score in result.items}
    # Same tier, same identity, same readiness -> the DISPLAYED score is equal.
    assert scores["traj_perf"] == pytest.approx(scores["traj_brand"])
    # ...and fit alone breaks the tie, in the direction of the fit values.
    assert [item.trajectory_id for item, _ in result.items][0] == "traj_perf"
    legs = result.legs_by_id
    assert legs["traj_perf"].fit > legs["traj_brand"].fit


def test_fit_never_moves_the_displayed_score() -> None:
    """Fit is an ordering signal, not a blended term.

    This test previously asserted the opposite (a present-but-zero fit leg
    dragged ``combined_fit`` down). That behaviour is the design error being
    corrected: blending fit across candidates with different identities pulls
    them together instead of apart. The leg still has to be RECORDED, because
    it orders within a tier and is shown on the card as ``fitPct``.
    """
    row = _row("t", start="marketing.analyst", target="marketing.manager")
    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: _LADDER.get(lid),
    ):
        without = score_trajectory_dual_fit(
            _profile(), row, target_level=MANAGER, start_level=ANALYST
        )
        zero_fit = score_trajectory_dual_fit(
            _profile(), row, target_level=MANAGER, start_level=ANALYST, fit=0.0
        )
        high_fit = score_trajectory_dual_fit(
            _profile(), row, target_level=MANAGER, start_level=ANALYST, fit=99.0
        )
    assert without.fit is None and without.fit_source is None
    assert without.combined_fit == pytest.approx(
        blend_fit_legs(without.role_fit, without.skill_fit)
    )
    # A present-but-zero fit leg is still distinguishable from an absent one --
    # on ``fit_source``, which is where that distinction belongs.
    assert zero_fit.fit_source == "embedding"
    assert zero_fit.fit == pytest.approx(0.0)
    # ...but neither 0 nor 99 moves the number the Riser sees.
    assert zero_fit.combined_fit == pytest.approx(without.combined_fit)
    assert high_fit.combined_fit == pytest.approx(without.combined_fit)


# --- fit orders within a tier, and never across one --------------------------


def test_fit_orders_within_a_tier() -> None:
    """Criterion C. Two rows in the SAME tier tie on the blend by construction
    (``match_tier == "exact"`` means the same target level, hence the same
    identity and the same readiness), so fit is the only ordering term left."""
    rows = [
        _row("low_fit", start="marketing.analyst", target="marketing.manager"),
        _row("high_fit", start="marketing.analyst", target="marketing.manager"),
    ]
    fits = {"low_fit": 40.0, "high_fit": 90.0}
    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: _LADDER.get(lid),
    ):
        duals = {
            r.trajectory_id: score_trajectory_dual_fit(
                _profile(),
                r,
                target_level=MANAGER,
                start_level=ANALYST,
                fit=fits[str(r.trajectory_id)],
            )
            for r in rows
        }
    assert duals["low_fit"].match_tier == duals["high_fit"].match_tier == bff.MATCH_TIER_EXACT
    assert duals["low_fit"].combined_fit == pytest.approx(duals["high_fit"].combined_fit)
    order = sorted(
        rows, key=lambda r: bff.dual_fit_sort_key(duals[str(r.trajectory_id)], "")
    )
    assert [r.trajectory_id for r in order] == ["high_fit", "low_fit"]


def test_fit_can_never_reorder_across_tiers() -> None:
    """Criterion D. Design decision D1 is identity-first: the stated ask beats
    preference. An exact-tier match with a WORSE fit must still outrank a
    one-rung overshoot with a better one."""
    exact = _row("exact", start="marketing.analyst", target="marketing.manager")
    over = _row("over", start="marketing.analyst", target="marketing.head")
    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: _LADDER.get(lid),
    ):
        d_exact = score_trajectory_dual_fit(
            _profile(), exact, target_level=MANAGER, start_level=ANALYST, fit=10.0
        )
        d_over = score_trajectory_dual_fit(
            _profile(), over, target_level=MANAGER, start_level=ANALYST, fit=99.0
        )
    assert d_exact.match_tier == bff.MATCH_TIER_EXACT
    assert d_over.match_tier == bff.MATCH_TIER_ONE_ABOVE
    assert d_over.fit > d_exact.fit
    order = sorted(
        [(d_over, "over"), (d_exact, "exact")],
        key=lambda pair: bff.dual_fit_sort_key(pair[0], pair[1]),
    )
    assert [name for _, name in order] == ["exact", "over"]


def test_match_tier_rank_is_best_first_and_unknown_sorts_last() -> None:
    ranks = [bff.match_tier_rank(t) for t in bff.MATCH_TIERS]
    assert ranks == sorted(ranks) == list(range(len(bff.MATCH_TIERS)))
    assert bff.match_tier_rank("something_new") > ranks[-1]
    assert bff.match_tier_rank(None) == bff.match_tier_rank(bff.MATCH_TIER_UNRESOLVED)


# --- every leg is loggable ----------------------------------------------------


def test_every_leg_carries_its_source() -> None:
    row = _row("t", start="marketing.analyst", target="marketing.manager")
    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: _LADDER.get(lid),
    ):
        dual = score_trajectory_dual_fit(
            _profile(), row, target_level=MANAGER, start_level=ANALYST, fit=70.0
        )
    assert dual.role_fit_source == "taxonomy"
    assert dual.skill_fit_source in ("expectations", "document")
    assert dual.fit_source == "embedding"


def test_identity_source_labels_the_title_fallback() -> None:
    """The two identity regimes are not on the same scale -- WRatio floors near
    47 where taxonomy identity reaches 20 -- so a mixed page must be
    diagnosable from the logs, exactly as ``skill_fit_source`` already is."""
    row = make_trajectory_item(
        trajectory_id="t",
        title="Marketing Analyst to Marketing Manager",
        start_title="Marketing Analyst",
        target_title="Marketing Manager",
    )
    with patch(
        "app.services.movement_classify.get_level_by_id", side_effect=lambda lid: None
    ), patch(
        "app.services.movement_classify.lookup_level", side_effect=lambda title: None
    ):
        dual = score_trajectory_dual_fit(_profile(), row, target_level=MANAGER)
    assert dual.role_fit_source == "title_fallback"


def test_title_free_fallback_no_longer_gives_half_the_base_away() -> None:
    """``item.title`` used to sit in BOTH field lists.

    A row titled "A to B" therefore scored ~100 on the CURRENT-role leg
    whenever A was the Riser's role, no matter how wrong B was -- and by the
    same amount for every candidate sharing a start, so it was magnitude
    without discrimination. Here the row's own start_title is wrong while the
    title still contains the Riser's current role: the leg must read the
    start_title.
    """
    row = make_trajectory_item(
        trajectory_id="t",
        title="Marketing Analyst to Marketing Manager",
        start_title="Warehouse Supervisor",
        target_title="Marketing Manager",
    )
    with patch(
        "app.services.movement_classify.get_level_by_id", side_effect=lambda lid: None
    ), patch(
        "app.services.movement_classify.lookup_level", side_effect=lambda title: None
    ):
        dual = score_trajectory_dual_fit(_profile(), row, target_level=MANAGER)
    assert dual.role_fit_source == "title_fallback"
    assert dual.role_fit < 90.0


# --- the generated card ------------------------------------------------------


def test_generated_card_earns_identity_100_but_not_readiness_100(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """It used to be forced to 100, twice.

    A generated path is the stated transition by construction, so identity of
    100 is earned. Readiness is whatever the profile's coverage of the target
    level's expectations actually is, and forcing the whole number asserts a
    readiness that was never measured.
    """
    from app.services.taxonomy.role_level_skills_loader import LevelSkillExpectation

    monkeypatch.setattr(
        bff,
        "get_level_skill_expectations",
        lambda level_id: (
            LevelSkillExpectation("communication", "core", 2),
            LevelSkillExpectation("stakeholder_mgmt", "core", 2),
            LevelSkillExpectation("team_leadership", "core", 2),
        ),
    )
    generated = _row("traj_generated", start="marketing.analyst", target="marketing.manager")
    dual = score_generated_path_fit(_profile(), generated)
    assert dual.role_fit == pytest.approx(100.0)
    assert dual.role_fit_source == "generated"
    assert dual.skill_fit is not None and dual.skill_fit < 100.0
    assert dual.combined_fit < 100.0


def test_generated_card_still_beats_a_one_rung_overshoot() -> None:
    """Dropping the forced 100 must not cost it its rank for the stated ask."""
    generated = _row("traj_generated", start="marketing.analyst", target="marketing.manager")
    overshoot = _row("traj_head", start="marketing.analyst", target="marketing.head")
    profile = _profile()
    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: _LADDER.get(lid),
    ):
        gen = score_generated_path_fit(profile, generated)
        other = score_trajectory_dual_fit(
            profile, overshoot, target_level=MANAGER, start_level=ANALYST
        )
    assert gen.combined_fit > other.combined_fit


def test_stub_cards_carry_one_honest_placeholder_not_two_fabrications() -> None:
    """88 and 82 were invented, and two different numbers implied a comparison
    that does not exist. With no catalog row all three legs are genuinely
    absent -- which is what the card now reports (null legs, tier
    "unresolved"). ``matchScorePct`` survives only as a single shared
    placeholder, because the current renderer paints "undefined%" without it;
    it is deleted once the frontend guards the field."""
    cards = bff.stub_paths_from_profile(_profile())
    assert len(cards) == 2
    for card in cards:
        assert card["matchScorePct"] == bff.STUB_PLACEHOLDER_MATCH_PCT
        assert isinstance(card["matchScorePct"], (int, float))
        # The honest part: nothing here was measured.
        assert card["identityPct"] is None
        assert card["readinessPct"] is None
        assert card["fitPct"] is None
        assert card["readinessSource"] is None
        assert card["matchTier"] == bff.MATCH_TIER_UNRESOLVED
    # One value for both cards -- never two, which would imply a ranking.
    assert cards[0]["matchScorePct"] == cards[1]["matchScorePct"]
    assert 88 not in {c["matchScorePct"] for c in cards}


# --- additive card fields: the legs, the tier, the readiness source ---------
#
# `12a9fee` computed three legs but only the blend reached the card; the legs
# lived in the log payloads. These pin them onto the card so a split display
# can be built without another backend change -- and pin that doing so changed
# nothing about `matchScorePct`.


def _dual(item, *, start=ANALYST, target=MANAGER, fit=None):
    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: _LADDER.get(lid),
    ):
        return score_trajectory_dual_fit(
            _profile(), item, start_level=start, target_level=target, fit=fit
        )


def _card(item, *, legs=None, score=70.0):
    return bff._catalog_item_to_path_dict(
        item, score=score, is_best=True, profile=_profile(), legs=legs
    )


NEW_KEYS = ("identityPct", "readinessPct", "fitPct", "matchTier", "readinessSource")


def test_every_card_producing_path_emits_a_numeric_match_score() -> None:
    """The break this whole change exists to prevent.

    The renderer interpolates the score unguarded, so an absent key paints
    "undefined%". Catalog, generated and stub cards must ALL carry a number --
    asserted together so no one path can regress silently.
    """
    gen_item = _row("t-gen", start="marketing.analyst", target="marketing.manager")
    catalog = _card(_row("t-cat", start="marketing.analyst", target="marketing.manager"))
    generated = _card(gen_item, legs=score_generated_path_fit(_profile(), gen_item))
    stubs = bff.stub_paths_from_profile(_profile())
    for card in [catalog, generated, *stubs]:
        assert "matchScorePct" in card, card.get("pathName")
        assert isinstance(card["matchScorePct"], (int, float))
        assert not isinstance(card["matchScorePct"], bool)
        assert 0 <= card["matchScorePct"] <= 100


def test_every_card_producing_path_emits_the_new_keys() -> None:
    """Shape is uniform across card types: present on all, never merely absent."""
    catalog = _card(_row("t-cat", start="marketing.analyst", target="marketing.manager"))
    stubs = bff.stub_paths_from_profile(_profile())
    for card in [catalog, *stubs]:
        for key in NEW_KEYS:
            assert key in card, key


def test_uncomputable_legs_are_none_not_absent() -> None:
    """A consumer must be able to tell "not measured" from "measured low"."""
    card = _card(_row("t-x", start="marketing.analyst", target="marketing.manager"))
    assert card["identityPct"] is None
    assert card["readinessPct"] is None
    assert card["fitPct"] is None
    assert card["readinessSource"] is None
    assert card["matchTier"] == bff.MATCH_TIER_UNRESOLVED


def test_fit_leg_is_none_when_embeddings_are_unavailable() -> None:
    """The common case today -- mock provider, or no stored vector."""
    item = _row("t-nofit", start="marketing.analyst", target="marketing.manager")
    assert _card(item, legs=_dual(item, fit=None))["fitPct"] is None
    assert _card(item, legs=_dual(item, fit=64.0))["fitPct"] == pytest.approx(64.0)


def test_legs_reach_the_card_as_the_values_that_were_scored() -> None:
    item = _row("t-legs", start="marketing.analyst", target="marketing.manager")
    legs = _dual(item, fit=55.0)
    card = _card(item, legs=legs, score=legs.combined_fit)
    assert card["identityPct"] == pytest.approx(round(legs.role_fit, 1))
    assert card["fitPct"] == pytest.approx(round(legs.fit, 1))
    if legs.skill_fit is None:
        assert card["readinessPct"] is None
    else:
        assert card["readinessPct"] == pytest.approx(round(legs.skill_fit, 1))


def test_readiness_source_is_the_scorers_own_label() -> None:
    """Reused verbatim, so a consumer can tell real expectations from the
    capped document fallback -- not re-derived here."""
    item = _row("t-src", start="marketing.analyst", target="marketing.manager")
    legs = _dual(item)
    assert _card(item, legs=legs)["readinessSource"] == legs.skill_fit_source
    assert legs.skill_fit_source in ("expectations", "document", None)


# --- matchTier: one comparison, two outputs ---------------------------------


@pytest.mark.parametrize(
    "target_level_id, expected_tier",
    [
        ("marketing.manager", bff.MATCH_TIER_EXACT),
        ("marketing.head", bff.MATCH_TIER_ONE_ABOVE),
        ("marketing.cmo", bff.MATCH_TIER_TWO_OR_MORE_ABOVE),
        ("marketing.analyst", bff.MATCH_TIER_BELOW_ASK),
        ("finance.manager", bff.MATCH_TIER_DIFFERENT_TRACK),
    ],
)
def test_match_tier_names_the_identity_relationship(
    target_level_id: str, expected_tier: str
) -> None:
    item = _row("t-tier", start="marketing.analyst", target=target_level_id)
    legs = _dual(item)
    assert legs.match_tier == expected_tier
    assert _card(item, legs=legs)["matchTier"] == expected_tier
    assert expected_tier in bff.MATCH_TIERS


@pytest.mark.parametrize(
    "target_level_id",
    [
        "marketing.manager",
        "marketing.head",
        "marketing.cmo",
        "marketing.analyst",
        "finance.manager",
        None,
    ],
)
def test_match_tier_agrees_with_the_identity_leg(target_level_id) -> None:
    """The tier must come from the SAME comparison that produced the leg, not a
    parallel derivation -- two derivations eventually disagree and the card
    shows a label contradicting its own number.

    Checked structurally: the tier is whatever ``_identity_with_tier`` returned
    alongside the score, and a resolved tier implies a resolved leg.
    """
    item = _row("t-agree", start="marketing.analyst", target=target_level_id)
    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: _LADDER.get(lid),
    ):
        score, tier = bff._identity_with_tier(
            item, start_level=ANALYST, target_level=MANAGER
        )
    legs = _dual(item)
    assert tier == legs.match_tier
    assert (score is None) == (tier == bff.MATCH_TIER_UNRESOLVED)
    if score is not None:
        assert score == pytest.approx(legs.role_fit)


def test_identity_leg_ordering_matches_the_tier_ordering() -> None:
    """Monotonicity across tiers: if the tier says "further from the ask", the
    identity number must agree."""

    def leg(target: str) -> float:
        return _dual(_row("t", start="marketing.analyst", target=target)).role_fit

    assert leg("marketing.manager") > leg("marketing.head") > leg("marketing.cmo")
    assert leg("finance.manager") < leg("marketing.head")


def test_unresolved_row_reports_unresolved_tier_not_a_verdict() -> None:
    """An un-backfilled row must not be labelled a wrong-track mismatch."""
    item = _row("t-unres", start="marketing.analyst", target=None)
    legs = _dual(item)
    assert legs.match_tier == bff.MATCH_TIER_UNRESOLVED
    assert legs.role_fit_source == "title_fallback"
    assert _card(item, legs=legs)["matchTier"] == bff.MATCH_TIER_UNRESOLVED


def test_generated_card_tier_is_exact_by_construction() -> None:
    """A generated path IS the stated transition -- the same fact that earns
    identity 100, so the tier agrees rather than being judged separately."""
    item = _row("t-gen", start="marketing.analyst", target="marketing.manager")
    legs = score_generated_path_fit(_profile(), item)
    assert legs.role_fit == 100.0
    assert legs.match_tier == bff.MATCH_TIER_EXACT
    assert _card(item, legs=legs)["identityPct"] == 100.0


# --- the additive guarantee -------------------------------------------------


def test_new_keys_do_not_disturb_the_existing_payload() -> None:
    """A frontend ignoring the new keys must behave exactly as before: same
    existing keys, same values, with or without ``legs``."""
    item = _row("t-add", start="marketing.analyst", target="marketing.manager")
    legs = _dual(item, fit=50.0)
    without = _card(item, score=77.0)
    with_legs = _card(item, legs=legs, score=77.0)
    existing = {k: v for k, v in without.items() if k not in NEW_KEYS}
    assert {k: v for k, v in with_legs.items() if k not in NEW_KEYS} == existing
    assert with_legs["matchScorePct"] == without["matchScorePct"] == 77
    # No key was renamed, removed or repurposed.
    assert set(with_legs) == set(without)
    assert set(NEW_KEYS).issubset(set(with_legs))
