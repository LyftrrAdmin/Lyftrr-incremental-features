"""Domain classification must come from the taxonomy, not a hardcoded list.

Regression guard for the production incident: a Riser asked for "Marketing
Analyst -> Marketing Manager in 2 years" and got Head of Marketing / CMO cards,
one of them describing a finance-team-leadership transition.

``_DOMAIN_GROUPS`` -- the hand-maintained keyword vocabulary that used to be
the ONLY domain mechanism -- covers fashion, healthcare, finance, software,
product and sales. There is no marketing group, and an empty target-group set
was treated as "no restriction", so the domain check passed anything. Every
test in this module must fail against that old hardcoded list.
"""

from __future__ import annotations

from typing import Any, Dict, Iterator

import pytest

from app.services.role_domain import (
    DOMAIN_GROUPS,
    DomainRef,
    DomainVerdict,
    compare_domains,
    normalize_function,
)
from tests.conftest import make_profile, make_trajectory_item

MARKETING_TAXONOMY: Dict[str, Any] = {
    "version": "test-marketing",
    "tracks": [
        {
            # Synthesized tracks carry whatever casing the LLM produced.
            "track_id": "synthetic_marketing",
            "display_name": "Marketing",
            "function": "Marketing",
            "is_synthetic": True,
            "levels": [
                {
                    "level_id": "mkt_analyst",
                    "ordinal": 1,
                    "canonical_title": "Marketing Analyst",
                    "aliases": ["Marketing Analyst"],
                },
                {
                    "level_id": "mkt_manager",
                    "ordinal": 2,
                    "canonical_title": "Marketing Manager",
                    "aliases": ["Marketing Manager", "Mktg Manager"],
                },
                {
                    "level_id": "mkt_head",
                    "ordinal": 3,
                    "canonical_title": "Head of Marketing",
                    "aliases": ["Head of Marketing"],
                },
            ],
        },
        {
            # A second marketing ladder whose function is spelled lowercase --
            # exactly the curated/synthesized casing split that exists live.
            "track_id": "curated_marketing_ops",
            "display_name": "Marketing Operations",
            "function": "marketing",
            "levels": [
                {
                    "level_id": "mktops_lead",
                    "ordinal": 1,
                    "canonical_title": "Marketing Operations Lead",
                    "aliases": ["Marketing Operations Lead"],
                }
            ],
        },
        {
            "track_id": "finance_leadership",
            "display_name": "Finance Leadership",
            "function": "finance",
            "levels": [
                {
                    "level_id": "fin_director",
                    "ordinal": 1,
                    "canonical_title": "Finance Director",
                    "aliases": ["Finance Director"],
                }
            ],
        },
    ],
}


@pytest.fixture()
def marketing_taxonomy() -> Iterator[None]:
    """Load a taxonomy containing a marketing ladder, then restore."""
    from app.services.taxonomy import loader

    loader._parse_taxonomy_payload(dict(MARKETING_TAXONOMY))
    try:
        yield
    finally:
        loader.invalidate_taxonomy_cache()


# ---------------------------------------------------------------------------
# The vocabulary gap this replaces
# ---------------------------------------------------------------------------


def test_marketing_has_no_hardcoded_domain_group() -> None:
    """Pins the premise: the keyword lists cannot answer for marketing.

    If someone "fixes" the next incident by adding a marketing entry to
    ``DOMAIN_GROUPS``, this fails and points them back here -- the mechanism,
    not the vocabulary, is what was wrong.
    """
    assert not any("marketing" in group for group in DOMAIN_GROUPS)


# ---------------------------------------------------------------------------
# Tier 1: taxonomy
# ---------------------------------------------------------------------------


def test_marketing_target_is_classified_from_the_taxonomy(marketing_taxonomy: None) -> None:
    """The regression guard for the actual bug.

    The old code produced an EMPTY group set for a marketing target, which read
    as "no restriction" and passed a finance role. The taxonomy answers
    ``Marketing`` vs ``finance`` and the verdict is determinate.
    """
    target = DomainRef.of("Marketing Manager", level_id="mkt_manager")

    same = compare_domains(DomainRef.of("Head of Marketing", level_id="mkt_head"), target)
    assert same is DomainVerdict.SAME

    different = compare_domains(
        DomainRef.of("Finance Director", level_id="fin_director"), target
    )
    assert different is DomainVerdict.DIFFERENT


def test_domain_resolves_from_free_text_title_not_just_level_id(
    marketing_taxonomy: None,
) -> None:
    """A bare title still resolves through the alias index."""
    assert (
        compare_domains(
            DomainRef.of("Finance Director"), DomainRef.of("Marketing Manager")
        )
        is DomainVerdict.DIFFERENT
    )


def test_function_comparison_is_case_insensitive(marketing_taxonomy: None) -> None:
    """Synthesized ``Marketing`` and curated ``marketing`` are one domain."""
    assert normalize_function("  Marketing ") == normalize_function("marketing")
    verdict = compare_domains(
        DomainRef.of("Marketing Operations Lead", level_id="mktops_lead"),
        DomainRef.of("Marketing Manager", level_id="mkt_manager"),
    )
    assert verdict is DomainVerdict.SAME


# ---------------------------------------------------------------------------
# Tier 3 fallback + "unknown is never same"
# ---------------------------------------------------------------------------


def test_text_fallback_still_answers_when_levels_do_not_resolve() -> None:
    """Unresolved roles fall back to the demoted keyword heuristic."""
    assert (
        compare_domains(DomainRef.of("Senior Software Engineer"), DomainRef.of("SDE"))
        is DomainVerdict.SAME
    )
    assert (
        compare_domains(DomainRef.of("Fashion Designer"), DomainRef.of("Sales Manager"))
        is DomainVerdict.DIFFERENT
    )


def test_undeterminable_domain_is_unknown_not_same() -> None:
    """Neither mechanism can place these -- and that must not read as SAME."""
    verdict = compare_domains(
        DomainRef.of("Chief Happiness Officer"), DomainRef.of("Community Steward")
    )
    assert verdict is DomainVerdict.UNKNOWN
    assert verdict is not DomainVerdict.SAME


# ---------------------------------------------------------------------------
# Call site: filter_catalog_by_stated_domain
# ---------------------------------------------------------------------------


def test_catalog_filter_drops_a_finance_row_wearing_a_marketing_title(
    marketing_taxonomy: None,
) -> None:
    """The incident shape: marketing-looking title, finance-shaped row.

    Under the keyword-only filter the row's "Marketing Manager" text overlapped
    the Riser's own distinctive tokens and it was kept. The taxonomy sees the
    row's ``target_level_id`` on a finance track and drops it.
    """
    from app.services.bff_trajectory_catalog import filter_catalog_by_stated_domain

    profile = make_profile(
        current_role="Marketing Analyst",
        target_role="Marketing Manager",
        resolved_current_level_id="mkt_analyst",
        resolved_target_level_id="mkt_manager",
    )
    finance_row = make_trajectory_item(
        trajectory_id="traj_finance_wearing_marketing",
        title="Marketing Analyst to Marketing Manager",
        start_title="Senior Financial Analyst",
        target_title="Marketing Manager",
        target_level_id="fin_director",
        document={"is_generated": True},
    )
    assert filter_catalog_by_stated_domain([(finance_row, 90.0)], profile) == []


def test_catalog_filter_keeps_a_real_marketing_row(marketing_taxonomy: None) -> None:
    from app.services.bff_trajectory_catalog import filter_catalog_by_stated_domain

    profile = make_profile(
        current_role="Marketing Analyst",
        target_role="Marketing Manager",
        resolved_current_level_id="mkt_analyst",
        resolved_target_level_id="mkt_manager",
    )
    marketing_row = make_trajectory_item(
        trajectory_id="traj_marketing",
        title="Marketing Analyst to Head of Marketing",
        start_title="Marketing Analyst",
        target_title="Head of Marketing",
        target_level_id="mkt_head",
        document={"is_generated": True},
    )
    kept = filter_catalog_by_stated_domain([(marketing_row, 90.0)], profile)
    assert [item.trajectory_id for item, _ in kept] == ["traj_marketing"]


def test_catalog_filter_does_not_treat_unknown_as_same_domain(
    marketing_taxonomy: None,
) -> None:
    """An item the taxonomy cannot place, against a determinate target, is not
    kept on the strength of "we could not tell"."""
    from app.services.bff_trajectory_catalog import filter_catalog_by_stated_domain

    profile = make_profile(
        current_role="Marketing Analyst",
        target_role="Marketing Manager",
        resolved_current_level_id="mkt_analyst",
        resolved_target_level_id="mkt_manager",
    )
    unplaceable = make_trajectory_item(
        trajectory_id="traj_unknown",
        title="Marketing Analyst to Chief Happiness Officer",
        start_title="Marketing Analyst",
        target_title="Chief Happiness Officer",
        document={"is_generated": True},
    )
    assert filter_catalog_by_stated_domain([(unplaceable, 90.0)], profile) == []
