"""Classify career movement from taxonomy-resolved levels and filter catalog candidates."""

from __future__ import annotations

import logging
from enum import Enum
from typing import List, Literal, Optional

from ..observability import emit_json
from ..schemas import TrajectorySearchItem
from .taxonomy.loader import get_level_by_id, lookup_level
from .taxonomy.types import LevelRecord, ResolvedRoles

log = logging.getLogger("app.movement")

TransitionType = Literal[
    "vertical_growth",
    "horizontal_pivot",
    "ic_to_management",
    "company_type_switch",
]


class Movement(str, Enum):
    VERTICAL = "vertical"
    HORIZONTAL = "horizontal"
    LATERAL = "lateral"
    UNKNOWN = "unknown"


def classify_movement(
    start: LevelRecord | None,
    target: LevelRecord | None,
) -> Movement:
    if start is None or target is None:
        return Movement.UNKNOWN
    if start.track_id != target.track_id:
        if target.is_management_track and not start.is_management_track:
            return Movement.HORIZONTAL
        return Movement.HORIZONTAL
    if target.ordinal > start.ordinal:
        return Movement.VERTICAL
    if target.ordinal == start.ordinal:
        return Movement.LATERAL
    return Movement.UNKNOWN


def movement_to_transition_type(movement: Movement, roles: ResolvedRoles) -> Optional[str]:
    if movement == Movement.UNKNOWN:
        return None
    target = roles.target
    start = roles.start
    if target and target.is_management_track and start and not start.is_management_track:
        return "ic_to_management"
    if movement == Movement.VERTICAL:
        return "vertical_growth"
    if movement in (Movement.HORIZONTAL, Movement.LATERAL):
        return "horizontal_pivot"
    return None


def _catalog_start_ordinal(item: TrajectorySearchItem) -> Optional[int]:
    lid = None
    doc = item.document or {}
    lid = doc.get("start_level_id") or getattr(item, "start_level_id", None)
    if lid:
        lv = get_level_by_id(str(lid))
        if lv:
            return lv.ordinal
    start = lookup_level_from_item_start(item)
    return start.ordinal if start else None


def _catalog_target_ordinal(item: TrajectorySearchItem) -> Optional[int]:
    doc = item.document or {}
    lid = doc.get("target_level_id")
    if lid:
        lv = get_level_by_id(str(lid))
        if lv:
            return lv.ordinal
    target = lookup_level_from_item_target(item)
    return target.ordinal if target else None


def lookup_level_from_item_start(item: TrajectorySearchItem) -> LevelRecord | None:
    if item.start_title:
        return lookup_level(item.start_title)
    return None


def lookup_level_from_item_target(item: TrajectorySearchItem) -> LevelRecord | None:
    if item.target_title:
        return lookup_level(item.target_title)
    return None


def _catalog_target_track(item: TrajectorySearchItem) -> Optional[str]:
    doc = item.document or {}
    lid = doc.get("target_level_id")
    if lid:
        lv = get_level_by_id(str(lid))
        if lv:
            return lv.track_id
    t = lookup_level_from_item_target(item)
    return t.track_id if t else None


def filter_vertical(
    candidates: List[TrajectorySearchItem],
    start: LevelRecord,
    target: LevelRecord,
) -> List[TrajectorySearchItem]:
    out: List[TrajectorySearchItem] = []
    for item in candidates:
        cat_start = _catalog_start_ordinal(item)
        cat_target = _catalog_target_ordinal(item)
        cat_track = _catalog_target_track(item)
        if cat_track and cat_track != start.track_id:
            continue
        if cat_start is not None and cat_start > start.ordinal:
            continue
        if cat_target is not None and cat_target < target.ordinal:
            continue
        out.append(item)
    return out or candidates


def filter_horizontal(
    candidates: List[TrajectorySearchItem],
    target: LevelRecord,
) -> List[TrajectorySearchItem]:
    out: List[TrajectorySearchItem] = []
    for item in candidates:
        cat_track = _catalog_target_track(item)
        doc = item.document or {}
        tid = doc.get("target_level_id")
        if tid and str(tid) == target.level_id:
            out.append(item)
            continue
        if cat_track == target.track_id:
            out.append(item)
    return out or candidates


def filter_lateral(
    candidates: List[TrajectorySearchItem],
    start: LevelRecord,
) -> List[TrajectorySearchItem]:
    out: List[TrajectorySearchItem] = []
    for item in candidates:
        cat_track = _catalog_target_track(item)
        if cat_track != start.track_id:
            continue
        cat_target_ord = _catalog_target_ordinal(item)
        if cat_target_ord is None or cat_target_ord == start.ordinal:
            out.append(item)
    return out or candidates


def filter_catalog_by_movement(
    candidates: List[TrajectorySearchItem],
    movement: Movement,
    roles: ResolvedRoles,
) -> List[TrajectorySearchItem]:
    if movement == Movement.UNKNOWN or not candidates:
        return candidates
    start, target = roles.start, roles.target
    if movement == Movement.VERTICAL and start and target:
        filtered = filter_vertical(candidates, start, target)
    elif movement == Movement.HORIZONTAL and target:
        filtered = filter_horizontal(candidates, target)
    elif movement == Movement.LATERAL and start:
        filtered = filter_lateral(candidates, start)
    else:
        filtered = candidates
    emit_json(
        log,
        logging.INFO,
        "movement.classified",
        movement=movement.value,
        in_count=len(candidates),
        out_count=len(filtered),
        start_level=start.level_id if start else None,
        target_level=target.level_id if target else None,
    )
    return filtered


def transition_type_boost(
    item: TrajectorySearchItem,
    expected_transition: Optional[str],
) -> float:
    if not expected_transition:
        return 0.0
    it = (item.transition_type or "").strip()
    if it == expected_transition:
        return 8.0
    return 0.0


def vertical_exact_target_boost(
    item: TrajectorySearchItem,
    target: LevelRecord | None,
) -> float:
    if target is None:
        return 0.0
    doc = item.document or {}
    tid = doc.get("target_level_id")
    if tid and str(tid) == target.level_id:
        return 5.0
    cat_ord = _catalog_target_ordinal(item)
    if cat_ord is not None and cat_ord == target.ordinal:
        return 3.0
    return 0.0
