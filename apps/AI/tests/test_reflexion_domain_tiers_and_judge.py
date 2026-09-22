"""Reflexion must defer to inference instead of vacuously passing, and must
judge the catalog ROW rather than the rendered card.

Two gaps, one incident (Marketing Analyst -> Marketing Manager surfaced a
finance-team-leadership path):

Gap A -- ``_title_in_domain_groups`` answered "no hardcoded group for this
target" with ``return True``. That both passed the candidate AND made
``_llm_domain_match`` -- which exists, is enabled in this deployment, and was
built for exactly this case -- unreachable.

Gap B -- ``check_target_relatedness`` fed the judge ``pathName`` (a rewritten
display string) and ``whyThisPath`` (the source row's subtitle), so the judge
saw a marketing-shaped title next to a finance-shaped summary and passed it.
It also never received the Riser's current role, so it was structurally blind
to a wrong START.
"""

from __future__ import annotations

from typing import Any, Dict, Iterator, List
from unittest.mock import AsyncMock, patch

import pytest

from app.services.role_domain import DomainVerdict
from app.services.trajectory_reflexion import (
    _JUDGE_SYSTEM,
    _is_seniority_variant_of,
    _target_domain_ref,
    _title_domain_verdict,
    check_target_relatedness,
    enforce_similar_options_related_to_target,
    enforce_single_target_domain_nearest_goal,
)
from tests.conftest import make_profile, make_trajectory_item
from tests.test_role_domain_taxonomy import MARKETING_TAXONOMY


@pytest.fixture()
def marketing_taxonomy() -> Iterator[None]:
    from app.services.taxonomy import loader

    loader._parse_taxonomy_payload(dict(MARKETING_TAXONOMY))
    try:
        yield
    finally:
        loader.invalidate_taxonomy_cache()


def _marketing_profile():
    return make_profile(
        current_role="Marketing Analyst",
        target_role="Marketing Manager",
        industry="Marketing",
        resolved_current_level_id="mkt_analyst",
        resolved_target_level_id="mkt_manager",
    )


# ---------------------------------------------------------------------------
# Gap A -- tiers
# ---------------------------------------------------------------------------


def test_marketing_target_no_longer_vacuously_passes_anything(
    marketing_taxonomy: None,
) -> None:
    """The old check returned True for ANY title once the group set was empty."""
    target = _target_domain_ref(_marketing_profile())
    assert _title_domain_verdict("Finance Director", target) is DomainVerdict.DIFFERENT
    assert _title_domain_verdict("Head of Marketing", target) is DomainVerdict.SAME


def test_undeterminable_title_is_unknown_not_same(marketing_taxonomy: None) -> None:
    target = _target_domain_ref(_marketing_profile())
    verdict = _title_domain_verdict("Growth Marketing Lead", target)
    assert verdict is DomainVerdict.UNKNOWN
    assert verdict is not DomainVerdict.SAME


@pytest.mark.asyncio
async def test_unknown_domain_reaches_the_llm_inference_tier(
    marketing_taxonomy: None,
) -> None:
    """The specific defect: a marketing target must REACH tier 2.

    Under the old short-circuit ``_llm_domain_match`` was never called for a
    target with no hardcoded group -- silently, because the candidate was kept
    either way.
    """
    judge = AsyncMock(return_value=True)
    with patch("app.services.trajectory_reflexion._llm_domain_match", new=judge):
        rc, violations = await enforce_single_target_domain_nearest_goal(
            {
                "suggestedNearTermTargets": [{"title": "Growth Marketing Lead"}],
                "realisticNearestStep": "Growth Marketing Lead",
            },
            _marketing_profile(),
            allow_llm_domain_fallback=True,
        )
    assert judge.await_count >= 1
    assert judge.await_args_list[0].args[0] == "Growth Marketing Lead"
    assert rc["realisticNearestStep"] == "Growth Marketing Lead"
    assert violations == []


@pytest.mark.asyncio
async def test_taxonomy_tier_answers_without_calling_the_llm(
    marketing_taxonomy: None,
) -> None:
    """Tier 1 is deterministic and free -- it must not spend an LLM call."""
    judge = AsyncMock(return_value=True)
    with patch("app.services.trajectory_reflexion._llm_domain_match", new=judge):
        rc, violations = await enforce_single_target_domain_nearest_goal(
            {
                "suggestedNearTermTargets": [{"title": "Head of Marketing"}],
                "realisticNearestStep": "Head of Marketing",
            },
            _marketing_profile(),
            allow_llm_domain_fallback=True,
        )
    assert judge.await_count == 0
    assert rc["suggestedNearTermTargets"][0]["title"] == "Head of Marketing"
    assert violations == []


@pytest.mark.asyncio
async def test_tier3_conservative_default_does_not_pass_unknown(
    marketing_taxonomy: None,
) -> None:
    """With no LLM available, an undecidable nearest goal is dropped and
    flagged -- never silently kept as if it were on-domain."""
    rc, violations = await enforce_single_target_domain_nearest_goal(
        {
            "suggestedNearTermTargets": [{"title": "Growth Marketing Lead"}],
            "realisticNearestStep": "Growth Marketing Lead",
        },
        _marketing_profile(),
        allow_llm_domain_fallback=False,
    )
    assert rc["suggestedNearTermTargets"] == []
    assert rc["realisticNearestStep"] == ""
    assert any("domain_undetermined" in v for v in violations)


@pytest.mark.asyncio
async def test_similar_options_flag_unknown_but_drop_different(
    marketing_taxonomy: None,
) -> None:
    """Tier 3 for the read-only "similar path" cards: DIFFERENT is dropped,
    UNKNOWN is kept but recorded (a bad secondary card is a smaller harm than
    an empty page, but it is still not a silent pass)."""
    paths: List[Dict[str, Any]] = [
        {"pathName": "Marketing Analyst to Head of Marketing", "isBestMatch": True},
        {"pathName": "Finance Director"},
        {"pathName": "Growth Marketing Lead"},
    ]
    kept, violations = await enforce_similar_options_related_to_target(
        paths, _marketing_profile(), allow_llm_verification=False
    )
    names = [c["pathName"] for c in kept]
    assert "Finance Director" not in names
    assert "Growth Marketing Lead" in names
    assert any("unrelated_similar_option" in v for v in violations)
    assert any("similar_option_domain_undetermined" in v for v in violations)


# ---------------------------------------------------------------------------
# Gap B -- the judge reads the row
# ---------------------------------------------------------------------------


def _row():
    return make_trajectory_item(
        trajectory_id="traj_incident",
        # The rewritten display title and the source subtitle are exactly the
        # two fields the judge must NOT be given.
        title="Marketing Analyst to Marketing Manager",
        start_title="Senior Financial Analyst",
        target_title="Head of Finance",
        start_level_id="fin_director",
        target_level_id="fin_director",
        document={"is_generated": True},
    )


@pytest.mark.asyncio
async def test_judge_receives_the_rows_titles_not_the_cards(
    marketing_taxonomy: None,
) -> None:
    row = _row()
    card = {
        "pathName": "Step Up Into Marketing Leadership",  # rewritten display string
        "whyThisPath": "Lead the finance team through a reporting overhaul.",
        "isBestMatch": True,
        "catalogTrajectoryId": "traj_incident",
    }
    judge = AsyncMock(return_value=(False, "start role is a finance role"))
    with patch(
        "app.services.trajectory_reflexion._gather_target_role_grounding",
        new=AsyncMock(return_value=""),
    ), patch("app.services.trajectory_reflexion._judge_target_relatedness", new=judge):
        related, reason = await check_target_relatedness(
            [card], _marketing_profile(), [row]
        )

    assert related is False
    kwargs = judge.await_args.kwargs
    assert kwargs["path_start_title"] == "Senior Financial Analyst"
    assert kwargs["path_target_title"] == "Head of Finance"
    assert kwargs["current_role"] == "Marketing Analyst"
    # The presentation fields must appear nowhere in what the judge was given.
    assert card["pathName"] not in kwargs.values()
    assert card["whyThisPath"] not in kwargs.values()
    assert reason == "start role is a finance role"


@pytest.mark.asyncio
async def test_grounding_searches_the_resolved_canonical_title(
    marketing_taxonomy: None,
) -> None:
    """The judge's reference snippets come from the canonical title, not the
    raw user string."""
    row = make_trajectory_item(
        trajectory_id="t1",
        title="x",
        start_title="Marketing Analyst",
        target_title="Head of Marketing",
    )
    card = {"pathName": "x", "isBestMatch": True, "catalogTrajectoryId": "t1"}
    grounding = AsyncMock(return_value="")
    profile = make_profile(
        current_role="Marketing Analyst",
        target_role="mktg manager",  # raw, messy user string
        industry="Marketing",
        resolved_target_level_id="mkt_manager",
    )
    with patch(
        "app.services.trajectory_reflexion._gather_target_role_grounding", new=grounding
    ), patch(
        "app.services.trajectory_reflexion._judge_target_relatedness",
        new=AsyncMock(return_value=(True, "")),
    ):
        await check_target_relatedness([card], profile, [row])

    assert grounding.await_args.kwargs["canonical_title"] == "Marketing Manager"
    assert "Mktg Manager" in grounding.await_args.kwargs["aliases"]


@pytest.mark.asyncio
async def test_a_path_with_an_unrelated_start_is_judgeable_as_unrelated(
    marketing_taxonomy: None,
) -> None:
    """The prompt must actually carry the start role and instruct on it --
    otherwise "wrong START" is not a question the judge can answer."""
    from app.services import trajectory_reflexion as tr

    seen: Dict[str, Any] = {}

    class _Chat:
        async def complete(self, messages, **kwargs):
            seen["system"] = messages[0]["content"]
            seen["user"] = messages[1]["content"]
            return '{"related": false, "reason": "path starts from a finance role"}'

    with patch.object(tr, "get_chat_provider", lambda: _Chat()):
        related, reason = await tr._judge_target_relatedness(
            current_role="Marketing Analyst",
            target_role="Marketing Manager",
            industry="Marketing",
            path_start_title="Senior Financial Analyst",
            path_target_title="Head of Finance",
            grounding="",
        )

    assert related is False
    assert "Senior Financial Analyst" in seen["user"]
    assert "Marketing Analyst" in seen["user"]
    assert "START" in _JUDGE_SYSTEM
    assert reason == "path starts from a finance role"


@pytest.mark.asyncio
async def test_judge_is_skipped_rather_than_fed_presentation_fields(
    marketing_taxonomy: None,
) -> None:
    """A card with no catalog row (stub card) is not judged at all."""
    judge = AsyncMock(return_value=(False, "nope"))
    with patch("app.services.trajectory_reflexion._judge_target_relatedness", new=judge):
        related, reason = await check_target_relatedness(
            [{"pathName": "Some Stub", "isBestMatch": True}], _marketing_profile(), []
        )
    assert judge.await_count == 0
    assert related is True
    assert reason == "no_catalog_row"


# ---------------------------------------------------------------------------
# Tier 0 -- a seniority variant of the target is the target's own domain
# ---------------------------------------------------------------------------


def test_seniority_variant_is_recognised_without_the_judge() -> None:
    """"Senior X" and "X" reduce to the same base title."""
    assert _is_seniority_variant_of("Senior Data Scientist", "Data Scientist") is True
    assert _is_seniority_variant_of("Lead Designer", "Designer") is True
    assert _is_seniority_variant_of("Data Scientist", "Data Scientist") is True
    # Narrow on purpose: only an identical base title answers SAME, so this
    # cannot resurrect the vacuous pass the tri-state verdict replaced.
    assert _is_seniority_variant_of("Senior Software Engineer", "Data Scientist") is False
    assert _is_seniority_variant_of("", "Data Scientist") is False


@pytest.mark.asyncio
async def test_seniority_variant_survives_with_the_judge_unavailable() -> None:
    """The regression that produced "Realistic Nearest Step: N/A".

    ``compare_domains`` answers UNKNOWN for "Senior Data Scientist" against a
    "Data Scientist" target, so with the LLM tier off, tier 3's conservative
    default dropped the one suggestion the same-role reality check had just
    computed. Tier 0 decides it mechanically instead.
    """
    judge = AsyncMock(return_value=True)
    with patch("app.services.trajectory_reflexion._llm_domain_match", new=judge):
        rc, violations = await enforce_single_target_domain_nearest_goal(
            {
                "suggestedNearTermTargets": [{"title": "Senior Data Scientist"}],
                "realisticNearestStep": "Senior Data Scientist",
            },
            make_profile(
                current_role="Data Scientist",
                target_role="Data Scientist",
                industry="Technology",
            ),
            allow_llm_domain_fallback=False,
        )
    assert rc["realisticNearestStep"] == "Senior Data Scientist"
    assert len(rc["suggestedNearTermTargets"]) == 1
    assert violations == []
    # Decided without the network, so the judge must not have been consulted.
    assert judge.await_count == 0
