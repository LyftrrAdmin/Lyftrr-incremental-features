"""Tests for movement classification."""

from __future__ import annotations

from unittest.mock import patch

from app.services.movement_classify import (
    Movement,
    classify_movement,
    filter_catalog_by_movement,
    filter_horizontal,
    movement_to_transition_type,
    overshoot_penalty,
    vertical_exact_target_boost,
)
from app.services.taxonomy.loader import load_taxonomy_from_json, resolve_profile_roles
from app.services.taxonomy.types import ResolvedRoles
from tests.conftest import make_trajectory_item


def test_vertical_sde1_to_sde3() -> None:
    load_taxonomy_from_json()
    roles = resolve_profile_roles("SDE-1", "Staff Engineer")
    mov = classify_movement(roles.start, roles.target)
    assert mov == Movement.VERTICAL
    assert movement_to_transition_type(mov, roles) == "vertical_growth"


def test_horizontal_sde_to_pm() -> None:
    load_taxonomy_from_json()
    roles = resolve_profile_roles("SDE-1", "Product Manager")
    mov = classify_movement(roles.start, roles.target)
    assert mov == Movement.HORIZONTAL
    assert movement_to_transition_type(mov, roles) == "horizontal_pivot"


def test_ic_to_management_sde_to_em() -> None:
    load_taxonomy_from_json()
    roles = resolve_profile_roles("SDE-1", "Engineering Manager")
    mov = classify_movement(roles.start, roles.target)
    assert mov == Movement.HORIZONTAL
    assert movement_to_transition_type(mov, roles) == "ic_to_management"


def test_unknown_unresolved_roles() -> None:
    load_taxonomy_from_json()
    roles = resolve_profile_roles("Chief Banana", "Other Banana")
    assert classify_movement(roles.start, roles.target) == Movement.UNKNOWN


def test_filter_vertical_keeps_superset() -> None:
    load_taxonomy_from_json()
    roles = resolve_profile_roles("SDE-1", "Staff Engineer")
    mov = classify_movement(roles.start, roles.target)
    candidates = [
        make_trajectory_item(
            trajectory_id="t1",
            title="SDE-1 to Staff",
            start_title="Software Engineer I",
            target_title="Staff Engineer",
            document={
                "start_level_id": "product_ic_eng.sde_1",
                "target_level_id": "product_ic_eng.sde_3",
            },
        ),
        make_trajectory_item(
            trajectory_id="t2",
            title="PM path",
            start_title="Product Manager",
            target_title="Senior Product Manager",
            document={"target_level_id": "product_management.pm"},
        ),
    ]
    out = filter_catalog_by_movement(candidates, mov, roles)
    ids = [c.trajectory_id for c in out]
    assert "t1" in ids
    assert "t2" not in ids


def _ask_one_rung_up():
    """SDE-1 -> Senior SWE: the structural twin of 'Marketing Analyst ->
    Marketing Manager', i.e. a one-level vertical ask on a ladder that also
    contains far more senior levels."""
    load_taxonomy_from_json()
    roles = resolve_profile_roles("SDE-1", "Senior Software Engineer")
    return roles, classify_movement(roles.start, roles.target)


def _item(tid: str, target_level_id: str, target_title: str):
    return make_trajectory_item(
        trajectory_id=tid,
        title=f"SDE-1 to {target_title}",
        start_title="Software Engineer I",
        target_title=target_title,
        document={
            "start_level_id": "product_ic_eng.sde_1",
            "target_level_id": target_level_id,
        },
    )


def test_filter_vertical_rejects_target_overshoot() -> None:
    """A path aiming far above the ask is not an answer to the ask.

    Regression for the live bug where "Marketing Analyst -> Marketing Manager
    in 2 years" returned two "Marketing Analyst -> Chief Marketing Officer"
    cards (4-7 and 8-12 years): filter_vertical had a floor but no ceiling, so
    every level senior to the target qualified.
    """
    roles, mov = _ask_one_rung_up()
    candidates = [
        _item("t_exact", "product_ic_eng.sde_2", "Senior Software Engineer"),
        _item("t_one_up", "product_ic_eng.sde_3", "Staff Engineer"),
        _item("t_way_up", "product_ic_eng.sde_4", "Principal Engineer"),
    ]
    ids = [c.trajectory_id for c in filter_catalog_by_movement(candidates, mov, roles)]
    assert "t_exact" in ids
    # Default trajectory_max_target_overshoot_levels=1 keeps the next rung...
    assert "t_one_up" in ids
    # ...and drops the two-rung overshoot (the "CMO" of this ladder).
    assert "t_way_up" not in ids


def test_filter_vertical_returns_empty_rather_than_unfiltered_pool() -> None:
    """No qualifying row must mean no rows -- not "here is everything".

    filter_vertical used to end in ``return out or candidates``, so when the
    catalog had nothing at the asked-for level the Riser was shown the entire
    unfiltered candidate pool as if it had been matched. Empty is the honest
    answer and routes the caller to LLM generation.
    """
    roles, mov = _ask_one_rung_up()
    candidates = [_item("t_way_up", "product_ic_eng.sde_4", "Principal Engineer")]
    assert filter_catalog_by_movement(candidates, mov, roles) == []


def test_ladder_kind_drives_ic_to_management_for_any_track() -> None:
    """A non-engineering management ladder must produce ic_to_management.

    is_management_track was hardcoded to track_id == "engineering_management",
    so a marketing (or any other) management ladder was invisible to it.
    """
    from app.services.taxonomy.types import LevelRecord, TrackRecord

    ic_track = TrackRecord(
        track_id="marketing_ic", display_name="Marketing IC", function="Marketing"
    )
    mgmt_track = TrackRecord(
        track_id="marketing_mgmt",
        display_name="Marketing Management",
        function="Marketing",
        ladder_kind="management",
    )
    start = LevelRecord(
        level_id="marketing_ic.analyst",
        track_id="marketing_ic",
        ordinal=1,
        canonical_title="Marketing Analyst",
        track=ic_track,
    )
    target = LevelRecord(
        level_id="marketing_mgmt.manager",
        track_id="marketing_mgmt",
        ordinal=1,
        canonical_title="Marketing Manager",
        track=mgmt_track,
    )
    roles = ResolvedRoles(start=start, target=target)
    mov = classify_movement(start, target)
    assert mov == Movement.HORIZONTAL
    assert movement_to_transition_type(mov, roles) == "ic_to_management"


def test_overshoot_penalty_orders_exact_target_above_one_rung_up() -> None:
    """Within the allowed window, closer to the ask must score higher."""
    roles, _mov = _ask_one_rung_up()
    exact = _item("t_exact", "product_ic_eng.sde_2", "Senior Software Engineer")
    one_up = _item("t_one_up", "product_ic_eng.sde_3", "Staff Engineer")
    assert overshoot_penalty(exact, roles.target) == 0.0
    assert overshoot_penalty(one_up, roles.target) > 0.0


def test_synthetic_ladder_uses_seniority_not_insertion_order() -> None:
    """Regression for the live marketing bug.

    `ordinal` (synthesis order) deliberately contradicts `seniority_rank`
    here: CMO and Analyst both hold ordinal 3 while Manager holds ordinal 2,
    but seniority_rank correctly orders them Analyst(2) < Manager(3) <
    CMO(5). If `level_seniority` reads `ordinal` instead of `seniority_rank`,
    two things break: classify_movement(analyst, manager) stops returning
    VERTICAL (ordinal makes it look like a lateral/downward move, not a step
    up), and the CMO candidate's overshoot -- computed from ordinal as 3-2=1,
    within the ceiling -- wrongly survives filtering instead of being
    rejected for its true seniority_rank overshoot of 5-3=2.
    """
    from app.services.taxonomy.types import LevelRecord, ResolvedRoles, TrackRecord

    track = TrackRecord(
        track_id="marketing_mgmt",
        display_name="Marketing Management",
        function="Marketing",
        is_synthetic=True,
        ladder_kind="management",
    )

    def lvl(level_id: str, ordinal: int, rank: int, title: str) -> LevelRecord:
        return LevelRecord(
            level_id=level_id,
            track_id="marketing_mgmt",
            ordinal=ordinal,
            canonical_title=title,
            track=track,
            is_synthetic=True,
            seniority_rank=rank,
        )

    # Insertion order (ordinal) deliberately contradicts seniority.
    cmo = lvl("marketing_mgmt.cmo", 3, 5, "Chief Marketing Officer")
    analyst = lvl("marketing_mgmt.analyst", 3, 2, "Marketing Analyst")
    manager = lvl("marketing_mgmt.manager", 2, 3, "Marketing Manager")

    roles = ResolvedRoles(start=analyst, target=manager)
    assert classify_movement(analyst, manager) == Movement.VERTICAL

    candidates = [
        make_trajectory_item(
            trajectory_id="t_manager",
            title="Marketing Analyst to Marketing Manager",
            start_title="Marketing Analyst",
            target_title="Marketing Manager",
            document={
                "start_level_id": "marketing_mgmt.analyst",
                "target_level_id": "marketing_mgmt.manager",
            },
        ),
        make_trajectory_item(
            trajectory_id="t_cmo",
            title="Marketing Analyst to Chief Marketing Officer",
            start_title="Marketing Analyst",
            target_title="Chief Marketing Officer",
            document={
                "start_level_id": "marketing_mgmt.analyst",
                "target_level_id": "marketing_mgmt.cmo",
            },
        ),
    ]

    with patch(
        "app.services.movement_classify.get_level_by_id",
        side_effect=lambda lid: {
            "marketing_mgmt.cmo": cmo,
            "marketing_mgmt.analyst": analyst,
            "marketing_mgmt.manager": manager,
        }.get(lid),
    ):
        ids = [
            c.trajectory_id
            for c in filter_catalog_by_movement(candidates, Movement.VERTICAL, roles)
        ]

    assert "t_manager" in ids
    assert "t_cmo" not in ids


def _column_only_target_level():
    """A level id that exists nowhere in the JSON taxonomy.

    Keeps ``_catalog_target_track`` unresolvable (get_level_by_id misses, and
    the item carries no target_title to fuzzy-match), so the ONLY way an item
    can survive filter_horizontal is the exact-identity fast path.
    """
    from app.services.taxonomy.types import LevelRecord, TrackRecord

    track = TrackRecord(
        track_id="backfilled_mktg",
        display_name="Marketing Management",
        function="Marketing",
        is_synthetic=True,
    )
    return LevelRecord(
        level_id="backfilled_mktg.manager",
        track_id="backfilled_mktg",
        ordinal=2,
        canonical_title="Marketing Manager",
        track=track,
        is_synthetic=True,
        seniority_rank=3,
    )


def _backfilled_item():
    """A row the 014 backfill touched: COLUMN set, no document key."""
    item = make_trajectory_item(
        trajectory_id="t_column_only",
        title="Marketing Analyst to Marketing Manager",
        target_level_id="backfilled_mktg.manager",
    )
    assert (item.document or {}).get("target_level_id") is None
    return item


def test_filter_horizontal_reads_target_level_id_from_the_column() -> None:
    """Backfilled rows must still take the exact-identity fast path.

    ``scripts/backfill_trajectory_level_ids`` writes the ``target_level_id``
    COLUMN, not the document JSONB. filter_horizontal read the document only,
    so every backfilled row lost the identity shortcut and survived (or not)
    purely on a track lookup that cannot resolve.
    """
    load_taxonomy_from_json()
    target = _column_only_target_level()
    out = filter_horizontal([_backfilled_item()], target)
    assert [c.trajectory_id for c in out] == ["t_column_only"]


def test_vertical_exact_target_boost_reads_target_level_id_from_the_column() -> None:
    """Column-only rows must earn the +5 exact-target boost, not the +3 tier."""
    load_taxonomy_from_json()
    target = _column_only_target_level()
    assert vertical_exact_target_boost(_backfilled_item(), target) == 5.0


# ---------------------------------------------------------------------------
# Unfilterable movement: never hand back the unfiltered pool
# ---------------------------------------------------------------------------


def test_classify_catalog_by_movement_flags_unknown_movement_as_passthrough() -> None:
    """Movement.UNKNOWN cannot filter, and that must be recorded, not hidden.

    The function returned ``candidates`` untouched -- the exact failure mode
    this branch exists to remove (an unfiltered pool presented as a match),
    reachable through a different door.
    """
    from app.services.movement_classify import classify_catalog_by_movement

    load_taxonomy_from_json()
    roles = resolve_profile_roles("Chief Banana", "Other Banana")
    candidates = [_item("t1", "product_ic_eng.sde_2", "Senior Software Engineer")]
    result = classify_catalog_by_movement(candidates, Movement.UNKNOWN, roles)
    assert result.items == candidates
    assert result.unfiltered_passthrough is True


def test_classify_catalog_by_movement_flags_unresolved_start_as_passthrough() -> None:
    """Start unresolved, target resolved: LATERAL/VERTICAL branches need start.

    ``classify_movement`` returns UNKNOWN when either leg is unresolved, so an
    unresolved start leg falls straight through with no filter applied.
    """
    from app.services.movement_classify import classify_catalog_by_movement
    from app.services.taxonomy.types import LevelRecord, ResolvedRoles, TrackRecord

    track = TrackRecord(track_id="product_ic_eng", display_name="Engineering")
    target = LevelRecord(
        level_id="product_ic_eng.sde_2",
        track_id="product_ic_eng",
        ordinal=2,
        canonical_title="Senior Software Engineer",
        track=track,
        seniority_rank=2,
    )
    roles = ResolvedRoles(start=None, target=target)
    mov = classify_movement(None, target)
    assert mov == Movement.UNKNOWN
    candidates = [_item("t1", "product_ic_eng.sde_2", "Senior Software Engineer")]
    result = classify_catalog_by_movement(candidates, mov, roles)
    assert result.unfiltered_passthrough is True


def test_classify_catalog_by_movement_does_not_flag_a_resolved_request() -> None:
    """The normal both-legs-resolved request must NOT be flagged.

    Guards against the fix routing every request to LLM generation.
    """
    from app.services.movement_classify import classify_catalog_by_movement

    roles, mov = _ask_one_rung_up()
    candidates = [_item("t_exact", "product_ic_eng.sde_2", "Senior Software Engineer")]
    result = classify_catalog_by_movement(candidates, mov, roles)
    assert result.unfiltered_passthrough is False
    assert [c.trajectory_id for c in result.items] == ["t_exact"]


def test_classify_catalog_by_movement_empty_input_is_not_a_passthrough() -> None:
    """No candidates means nothing was leaked; EMPTY_RETRIEVAL already covers it."""
    from app.services.movement_classify import classify_catalog_by_movement

    load_taxonomy_from_json()
    roles = resolve_profile_roles("Chief Banana", "Other Banana")
    result = classify_catalog_by_movement([], Movement.UNKNOWN, roles)
    assert result.items == []
    assert result.unfiltered_passthrough is False
