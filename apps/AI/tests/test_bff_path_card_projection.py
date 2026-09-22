"""Tests for BFF path card salary, effort, and ROI projection mappers."""

from __future__ import annotations

from app.services.bff_trajectory_catalog import (
    ProfileFields,
    _catalog_item_to_path_dict,
    _display_role_title,
    _effort_from_doc,
    _roi_from_doc,
    _salary_lpa_from_doc,
    _skill_gap_count,
    _timeline_from_doc,
    compose_requested_and_catalog_cards,
    filter_catalog_by_stated_domain,
)
from tests.conftest import make_trajectory_item


def _doc_with_salary(
    *,
    target_min: int = 2_800_000,
    target_max: int = 5_000_000,
    start_min: int = 1_200_000,
    start_max: int = 2_200_000,
    start_median: int = 1_600_000,
    target_median: int = 3_800_000,
    difficulty: str | None = "challenging",
    roi_multiplier: float | None = 2.3,
) -> dict:
    doc: dict = {
        "total_duration_months_min": 24,
        "total_duration_months_max": 36,
        "start_role": {
            "salary_range_inr": {
                "tier_2": {
                    "min": start_min,
                    "max": start_max,
                    "median": start_median,
                }
            }
        },
        "target_role": {
            "salary_range_inr": {
                "tier_2": {
                    "min": target_min,
                    "max": target_max,
                    "median": target_median,
                }
            },
            "key_skills": [
                {"skill": "System Design", "skill_key": "system_design"},
            ],
        },
    }
    if difficulty is not None:
        doc["difficulty"] = difficulty
    if roi_multiplier is not None:
        doc["roi_summary"] = {"salary_growth_multiplier": roi_multiplier}
    return doc


def test_salary_lpa_from_tier2() -> None:
    doc = _doc_with_salary()
    assert _salary_lpa_from_doc(doc) == "28-50"


def test_salary_lpa_no_duration_fallback() -> None:
    doc = {"total_duration_months_min": 24, "total_duration_months_max": 36}
    assert _salary_lpa_from_doc(doc) == "—"


def test_salary_lpa_from_median_only() -> None:
    doc = {
        "target_role": {
            "salary_range_inr": {"tier_2": {"median": 4_500_000}},
        }
    }
    assert _salary_lpa_from_doc(doc) == "45"


def test_salary_lpa_from_final_stage_when_target_missing() -> None:
    doc = {
        "stages": [
            {"salary_at_stage_end_inr": {"tier_2": {"min": 3_000_000, "max": 6_000_000}}},
        ]
    }
    assert _salary_lpa_from_doc(doc) == "30-60"


def test_effort_challenging_is_high() -> None:
    assert _effort_from_doc({"difficulty": "challenging"}) == "high"


def test_effort_missing_defaults_medium() -> None:
    assert _effort_from_doc({}) == "medium"


def test_effort_very_hard_is_very_high() -> None:
    assert _effort_from_doc({"difficulty": "very_hard"}) == "very_high"


def test_roi_from_summary() -> None:
    doc = _doc_with_salary(roi_multiplier=2.3)
    assert _roi_from_doc(doc) == "2.3x"


def test_roi_derived_from_salary_medians() -> None:
    doc = _doc_with_salary(roi_multiplier=None)
    assert _roi_from_doc(doc) == "2.4x"


def test_skill_gap_count_is_missing_target_skills() -> None:
    doc = _doc_with_salary()
    profile = ProfileFields(skills=("python", "fintech"))
    assert _skill_gap_count(doc, profile) == 1


def test_skill_gap_count_matches_skills_you_will_build() -> None:
    doc = {
        "stages": [
            {
                "skills_to_acquire": [
                    {"skill_name": "Financial Modeling"},
                    {"skill_name": "Accounting Principles"},
                    {"skill_name": "Budgeting & Forecasting"},
                    {"skill_name": "Stakeholder Management", "skill_key": "stakeholder_mgmt"},
                ]
            }
        ],
        "target_role": {
            "key_skills": [{"skill": "System Design", "skill_key": "system_design"}],
        },
    }
    profile = ProfileFields(skills=("python", "system_design", "stakeholder_mgmt"))
    assert _skill_gap_count(doc, profile) == 3


def test_generated_path_card_uses_ai_source() -> None:
    item = make_trajectory_item(
        trajectory_id="traj_gen_cfo",
        title="Software Development Engineer to Chief Financial Officer",
        start_title="Software Development Engineer",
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
    card = _catalog_item_to_path_dict(
        item,
        score=66.0,
        is_best=False,
        profile=ProfileFields(current_role="SDE", target_role="CFO"),
    )
    assert card["source"] == "ai"


def test_compose_puts_requested_ai_path_first_at_100_with_curated_neighbors() -> None:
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
    curated_a = make_trajectory_item(
        trajectory_id="traj_em",
        title="SDE to Engineering Team Lead",
        start_title="SDE",
        target_title="Engineering Team Lead",
        document={"source_attribution": ["Expert review"], "difficulty": "challenging"},
    )
    curated_dup = make_trajectory_item(
        trajectory_id="traj_cfo_stub",
        title="Software Development Engineer to Chief Financial Officer",
        start_title="SDE",
        target_title="Chief Financial Officer",
        document={"source_attribution": ["Expert review"], "difficulty": "moderate"},
    )
    profile = ProfileFields(
        current_role="SDE",
        target_role="Chief Financial Officer",
        movement_type="switch_careers",
    )
    cards = compose_requested_and_catalog_cards(
        profile,
        requested=[(generated, 54.0)],
        catalog=[(curated_a, 67.0), (curated_dup, 66.0)],
    )
    assert cards[0]["catalogTrajectoryId"] == "traj_gen_cfo"
    # Was ``== 100``. Under the three-leg score only the IDENTITY leg is
    # legitimately 100 for a generated card -- it IS the stated transition by
    # construction -- while readiness and fit are measured like any other row.
    # Forcing the whole number asserted a readiness nobody measured, and with
    # more traffic routing to generation it would have made 100% the modal
    # value. The card carries the score it was handed (54.0 here, already
    # three-leg scored upstream by score_generated_path_fit); it still leads
    # the page, which is the property this test is really about.
    assert cards[0]["matchScorePct"] == 54
    assert cards[0]["source"] == "ai"
    assert cards[0]["isBestMatch"] is True
    assert cards[0]["effortLevel"] == "high"
    neighbor_ids = [c["catalogTrajectoryId"] for c in cards[1:]]
    assert "traj_em" in neighbor_ids
    assert "traj_cfo_stub" not in neighbor_ids
    assert all(c["source"] == "curated" for c in cards[1:])


def test_timeline_collapses_equal_years() -> None:
    assert _timeline_from_doc(
        {"total_duration_months_min": 12, "total_duration_months_max": 12}
    ) == "1 year"
    assert _timeline_from_doc(
        {"total_duration_months_min": 12, "total_duration_months_max": 18}
    ) == "1 year"
    assert _timeline_from_doc(
        {"total_duration_months_min": 24, "total_duration_months_max": 36}
    ) == "2-3 years"


def test_skill_gap_count_is_not_padded_to_twelve() -> None:
    doc = {
        "stages": [
            {
                "skills_to_acquire": [
                    {"skill_name": "Draping"},
                    {"skill_name": "Textile Sourcing"},
                    {"skill_name": "Collection Planning"},
                    {"skill_name": "Brand Storytelling"},
                    {"skill_name": "Retail Merchandising"},
                ]
            }
        ]
    }
    assert _skill_gap_count(doc, ProfileFields(skills=("python",))) == 5


def test_display_role_title_unwraps_dict_and_repr() -> None:
    assert (
        _display_role_title({"title": "Product Manager (FinTech)", "alternate_titles": ["TPM"]})
        == "Product Manager (FinTech)"
    )
    leaked = str({"title": "Finance Manager", "alternate_titles": ["FP&A Manager"]})
    assert _display_role_title(leaked) == "Finance Manager"


def test_compose_drops_off_domain_neighbors() -> None:
    requested = make_trajectory_item(
        trajectory_id="traj_fashion",
        title="Fashion Designer to Head of Fashion",
        start_title="Fashion Designer",
        target_title="Head of Fashion",
        document={"is_generated": True, "source_attribution": ["AI-generated on demand"]},
    )
    off_domain = make_trajectory_item(
        trajectory_id="traj_digital",
        title="Assistant Manager to VP of Digital Transformation",
        start_title="Assistant Manager",
        target_title="VP of Digital Transformation",
        industry="Technology",
        document={"source_attribution": ["Expert review"]},
    )
    nearby = make_trajectory_item(
        trajectory_id="traj_design_lead",
        title="Designer to Lead Product Designer",
        start_title="Fashion Designer",
        target_title="Lead Fashion Designer",
        industry="Fashion",
        document={"source_attribution": ["Expert review"]},
    )
    profile = ProfileFields(
        current_role="Fashion Designer",
        target_role="Head of Fashion",
        industry="Fashion",
        movement_type="grow_in_role",
    )
    filtered = filter_catalog_by_stated_domain(
        [(off_domain, 75.0), (nearby, 73.0)],
        profile,
    )
    ids = [item.trajectory_id for item, _ in filtered]
    assert "traj_digital" not in ids
    assert "traj_design_lead" in ids
    cards = compose_requested_and_catalog_cards(
        profile,
        requested=[(requested, 54.0)],
        catalog=[(off_domain, 75.0), (nearby, 73.0)],
    )
    neighbor_ids = [c["catalogTrajectoryId"] for c in cards[1:]]
    assert "traj_digital" not in neighbor_ids
    assert "traj_design_lead" in neighbor_ids


def test_compose_drops_product_design_neighbors_for_fashion() -> None:
    requested = make_trajectory_item(
        trajectory_id="traj_fashion",
        title="Fashion Designer to Head of Fashion",
        start_title="Fashion Designer",
        target_title="Head of Fashion",
        document={"is_generated": True},
    )
    product_design = make_trajectory_item(
        trajectory_id="traj_product_design",
        title="Designer to Lead Product Designer (Design System Focus)",
        start_title="Designer",
        target_title="Lead Product Designer",
        industry="Technology",
        document={"source_attribution": ["Expert review"]},
    )
    profile = ProfileFields(
        current_role="Fashion Designer",
        target_role="Head of Fashion",
        industry="Fashion",
    )
    cards = compose_requested_and_catalog_cards(
        profile,
        requested=[(requested, 54.0)],
        catalog=[(product_design, 71.0)],
    )
    assert [c["catalogTrajectoryId"] for c in cards] == ["traj_fashion"]


def test_compose_ignores_generic_specialisation_and_industry() -> None:
    requested = make_trajectory_item(
        trajectory_id="traj_fashion",
        title="Fashion Designer to Head of Fashion",
        start_title="Fashion Designer",
        target_title="Head of Fashion",
        document={"is_generated": True},
    )
    product_design = make_trajectory_item(
        trajectory_id="traj_product_design",
        title="Designer to Lead Product Designer (Design System Focus)",
        start_title="Designer",
        target_title="Lead Product Designer",
        industry="Technology",
        document={"source_attribution": ["Expert review"]},
    )
    digital = make_trajectory_item(
        trajectory_id="traj_digital",
        title="Assistant Manager to VP of Digital Transformation",
        start_title="Assistant Manager",
        target_title="VP of Digital Transformation",
        industry="Technology",
        document={"source_attribution": ["Expert review"]},
    )
    profile = ProfileFields(
        current_role="Fashion Designer",
        target_role="Head of Fashion",
        industry="Technology",
        professional_function="Design (UX/UI)",
    )
    cards = compose_requested_and_catalog_cards(
        profile,
        requested=[(requested, 54.0)],
        catalog=[(product_design, 71.0), (digital, 75.0)],
    )
    assert [c["catalogTrajectoryId"] for c in cards] == ["traj_fashion"]


def test_filter_does_not_restore_off_domain_when_empty() -> None:
    digital = make_trajectory_item(
        trajectory_id="traj_digital",
        title="Assistant Manager to VP of Digital Transformation",
        start_title="Assistant Manager",
        target_title="VP of Digital Transformation",
        industry="Technology",
    )
    profile = ProfileFields(
        current_role="Fashion Designer",
        target_role="Head of Fashion",
        industry="Fashion",
    )
    kept = filter_catalog_by_stated_domain([(digital, 80.0)], profile)
    assert kept == []


def test_path_card_shows_the_real_start_role_of_a_curated_row() -> None:
    """RC9: a curated row that begins somewhere else must say so.

    The score penalises a start above the Riser's level; titling the card
    with the Riser's own role hid the reason for the penalty, so a correctly
    low score read as arbitrary.
    """
    item = make_trajectory_item(
        trajectory_id="traj_eng_senior_swe_to_engineering_manager",
        title="Senior Software Engineer to Engineering Manager",
        start_title="Senior Software Engineer",
        target_title="Engineering Manager",
        document={},
    )
    profile = ProfileFields(
        current_role="Junior Software Engineer",
        target_role="Engineering Manager",
        industry="Technology",
    )
    cards = compose_requested_and_catalog_cards(
        profile,
        requested=[],
        catalog=[(item, 50.0)],
    )
    assert cards, "the curated row should still be carded"
    assert cards[0]["pathName"] == "Senior Software Engineer to Engineering Manager"
    assert "Junior Software Engineer" not in cards[0]["pathName"]


def test_path_card_keeps_user_start_role() -> None:
    item = make_trajectory_item(
        trajectory_id="traj_fashion",
        title="Assistant Manager to Head of Fashion",
        start_title="Assistant Manager",
        target_title="Head of Fashion",
        document={"is_generated": True},
    )
    profile = ProfileFields(
        current_role="Fashion Designer",
        target_role="Head of Fashion",
        industry="Fashion",
    )
    cards = compose_requested_and_catalog_cards(
        profile,
        requested=[(item, 54.0)],
        catalog=[],
    )
    assert cards[0]["pathName"].startswith("Fashion Designer")
    assert "Assistant Manager" not in cards[0]["pathName"]


def test_best_match_follows_the_score_not_the_position() -> None:
    """The badge must land on the highest-scoring card, not the first appended.

    The generated card is appended before the catalog cards. That was only safe
    while the generated card was forced to ``matchScorePct = 100``; this release
    scores it for real, so it is beatable. Without an explicit sort a 70% card
    carries "Best match" above a 75% one -- a card contradicting its own number,
    which is the exact class this work exists to eliminate.
    """
    from app.services.bff_trajectory_catalog import DualFitScore

    generated = make_trajectory_item(
        trajectory_id="traj_gen",
        title="SDE to Engineering Manager",
        start_title="SDE",
        target_title="Engineering Manager",
        document={"difficulty": "challenging"},
    )
    curated = make_trajectory_item(
        trajectory_id="traj_cur",
        title="SDE to Engineering Manager",
        start_title="Software Development Engineer",
        target_title="Engineering Manager (People)",
        document={"source_attribution": ["Expert review"], "difficulty": "moderate"},
    )
    profile = ProfileFields(current_role="SDE", target_role="Engineering Manager")

    legs = {
        "traj_gen": DualFitScore(
            role_fit=100.0, skill_fit=40.0, combined_fit=70.0, match_tier="exact"
        ),
        "traj_cur": DualFitScore(
            role_fit=100.0, skill_fit=50.0, combined_fit=75.0, match_tier="exact"
        ),
    }
    cards = compose_requested_and_catalog_cards(
        profile,
        requested=[(generated, 70.0)],
        catalog=[(curated, 75.0)],
        legs_by_id=legs,
    )
    assert len(cards) == 2, [c["catalogTrajectoryId"] for c in cards]
    assert cards[0]["catalogTrajectoryId"] == "traj_cur"
    assert cards[0]["isBestMatch"] is True
    assert cards[1]["catalogTrajectoryId"] == "traj_gen"
    assert cards[1]["isBestMatch"] is False
    # The badge and the number agree -- that is the whole property.
    assert cards[0]["matchScorePct"] >= cards[1]["matchScorePct"]


def test_best_match_falls_back_to_score_when_legs_are_absent() -> None:
    """With no leg breakdown, order by the displayed score. Same degradation
    rule retarget_cards_to_nearer_goal uses: no evidence never outranks some."""
    generated = make_trajectory_item(
        trajectory_id="traj_gen",
        title="SDE to Engineering Manager",
        start_title="SDE",
        target_title="Engineering Manager",
    )
    curated = make_trajectory_item(
        trajectory_id="traj_cur",
        title="SDE to Engineering Manager",
        start_title="Software Development Engineer",
        target_title="Engineering Manager (People)",
        document={"source_attribution": ["Expert review"]},
    )
    profile = ProfileFields(current_role="SDE", target_role="Engineering Manager")
    cards = compose_requested_and_catalog_cards(
        profile,
        requested=[(generated, 61.0)],
        catalog=[(curated, 88.0)],
    )
    assert len(cards) == 2, [c["catalogTrajectoryId"] for c in cards]
    assert cards[0]["catalogTrajectoryId"] == "traj_cur"
    assert cards[0]["isBestMatch"] is True
    assert cards[1]["isBestMatch"] is False
