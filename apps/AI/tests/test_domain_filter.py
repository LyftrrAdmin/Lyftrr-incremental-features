"""Regression tests for filter_catalog_by_stated_domain.

Covers the bug where LLM-generated catalog rows (ensure_catalog_entry_for_query)
get their industry/function fields stamped from the QUERYING profile at
generation time rather than the target role's real domain -- e.g. a "DevOps
Engineer to Fashion Designer" row persisted with industry="Information
Technology", function="Engineering". Trusting those fields (or a title/
start_title that always echoes the profile's own current role) made the
domain filter vacuous for exactly the out-of-domain pivots it exists to
catch.
"""

from __future__ import annotations

from app.services.bff_trajectory_catalog import filter_catalog_by_stated_domain
from tests.conftest import make_profile, make_trajectory_item


def test_generated_out_of_domain_target_is_filtered_out():
    profile = make_profile(current_role="DevOps Engineer", target_role="Chief Executive Officer")
    fashion_item = make_trajectory_item(
        trajectory_id="traj_gen_fashion",
        title="DevOps Engineer to Fashion Designer",
        start_title="DevOps Engineer",
        target_title="Fashion Designer",
        industry="Information Technology",  # corrupted: inherited from profile at gen time
        document={
            "function": "Engineering",  # also corrupted
            "tags": ["Fashion Design", "Creative Industry", "Career Change"],
            "is_generated": True,
        },
    )
    kept = filter_catalog_by_stated_domain([(fashion_item, 75.0)], profile)
    assert kept == []


def test_generated_same_domain_target_is_kept():
    profile = make_profile(current_role="DevOps Engineer", target_role="Chief Executive Officer")
    sre_item = make_trajectory_item(
        trajectory_id="traj_gen_sre",
        title="DevOps Engineer to Site Reliability Engineering Director",
        start_title="DevOps Engineer",
        target_title="Site Reliability Engineering Director",
        industry="Information Technology",
        document={
            "function": "Engineering",
            "tags": ["Engineering Leadership", "Infrastructure"],
            "is_generated": True,
        },
    )
    kept = filter_catalog_by_stated_domain([(sre_item, 80.0)], profile)
    assert len(kept) == 1
    assert kept[0][0].trajectory_id == "traj_gen_sre"


def test_generated_row_with_cross_domain_tags_is_filtered_out():
    """Tags on a generated row can legitimately mix origin- and destination-
    domain vocabulary (e.g. a technical-to-CEO path tagged with both
    "Software Development" and "Executive Management"). Domain evidence for
    generated rows must come from target_title alone, or a query for an
    unrelated engineering target picks up a stray CEO-targeted row just
    because one of its tags says "Tech Leadership"."""
    profile = make_profile(current_role="Senior Software Engineer", target_role="Staff Engineer")
    ceo_item = make_trajectory_item(
        trajectory_id="traj_gen_ceo",
        title="From Code to C-Suite: SDE to Chief Executive Officer",
        start_title="SDE",
        target_title="Chief Executive Officer",
        industry="Information Technology",
        document={
            "function": "Engineering",
            "tags": [
                "Software Development",
                "Leadership",
                "Executive Management",
                "Business Strategy",
                "Entrepreneurship",
                "Tech Leadership",
                "CEO",
            ],
            "is_generated": True,
        },
    )
    kept = filter_catalog_by_stated_domain([(ceo_item, 86.0)], profile)
    assert kept == []


def test_curated_row_still_uses_broad_metadata():
    # Curated (non-generated) rows have trustworthy industry/function/title
    # data, so the broader signal should still apply for them.
    profile = make_profile(current_role="DevOps Engineer", target_role="Chief Executive Officer")
    curated_item = make_trajectory_item(
        trajectory_id="traj_curated_1",
        title="Senior Engineer to Engineering Director",
        start_title="Senior Engineer",
        target_title="Engineering Director",
        industry="Information Technology",
        document={"function": "Engineering"},
    )
    kept = filter_catalog_by_stated_domain([(curated_item, 60.0)], profile)
    assert len(kept) == 1
