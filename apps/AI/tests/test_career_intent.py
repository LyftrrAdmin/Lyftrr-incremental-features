"""User-stated career move and salary-dip preferences."""

from __future__ import annotations

from app.services.career_intent import (
    apply_stated_career_move,
    filter_catalog_by_salary_dip,
    path_has_salary_dip,
)
from app.services.movement_classify import Movement
from tests.conftest import make_trajectory_item


def test_stated_grow_in_track_forces_vertical() -> None:
    assert apply_stated_career_move(Movement.HORIZONTAL, "grow_in_track") == Movement.VERTICAL


def test_stated_switch_careers_forces_horizontal() -> None:
    assert apply_stated_career_move(Movement.VERTICAL, "switch_careers") == Movement.HORIZONTAL


def test_stated_exploring_clears_movement_filter() -> None:
    assert apply_stated_career_move(Movement.VERTICAL, "exploring") == Movement.UNKNOWN


def test_absent_career_move_keeps_inferred_movement() -> None:
    assert apply_stated_career_move(Movement.VERTICAL, None) == Movement.VERTICAL
    assert apply_stated_career_move(Movement.VERTICAL, "") == Movement.VERTICAL


def _item_with_dip(tid: str, *, has_dip: bool, months: int = 18) -> object:
    return make_trajectory_item(
        trajectory_id=tid,
        title=tid,
        document={
            "roi_summary": {
                "salary_dip_risk": {
                    "has_dip": has_dip,
                    "dip_duration_months": months,
                }
            }
        },
    )


def test_not_at_all_drops_paths_with_a_salary_dip() -> None:
    keep = _item_with_dip("no_dip", has_dip=False)
    drop = _item_with_dip("dip", has_dip=True)
    out = filter_catalog_by_salary_dip([keep, drop], "not_at_all")
    assert [c.trajectory_id for c in out] == ["no_dip"]


def test_short_term_keeps_brief_dips_only() -> None:
    brief = _item_with_dip("brief", has_dip=True, months=6)
    long = _item_with_dip("long", has_dip=True, months=24)
    out = filter_catalog_by_salary_dip([brief, long], "short_term")
    assert [c.trajectory_id for c in out] == ["brief"]


def test_comfortable_does_not_filter() -> None:
    items = [
        _item_with_dip("a", has_dip=True),
        _item_with_dip("b", has_dip=False),
    ]
    out = filter_catalog_by_salary_dip(items, "comfortable")
    assert [c.trajectory_id for c in out] == ["a", "b"]


def test_path_has_salary_dip_reads_roi_summary() -> None:
    assert path_has_salary_dip(_item_with_dip("x", has_dip=True)) is True
    assert path_has_salary_dip(_item_with_dip("y", has_dip=False)) is False
