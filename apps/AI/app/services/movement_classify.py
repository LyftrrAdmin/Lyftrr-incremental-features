"""Classify career movement from taxonomy-resolved levels and filter catalog candidates."""

from __future__ import annotations

import logging
from enum import Enum
from typing import List, Literal, Optional

from ..config import get_settings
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
        # Both arms of the old is_management_track branch here returned
        # HORIZONTAL. The ladder-shape distinction that branch was reaching for
        # lives in movement_to_transition_type, which is where it is used.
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
    if (
        target
        and start
        and target.ladder_kind == "management"
        and start.ladder_kind != "management"
    ):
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


def target_overshoot_levels(
    item: TrajectorySearchItem,
    target: LevelRecord | None,
) -> int:
    """How many ordinals the item's target sits ABOVE the Riser's stated target.

    0 when at/below the ask, or when either side's ordinal is unknown (an
    unresolved title must not be punished as if it were an overshoot).
    """
    if target is None:
        return 0
    cat_target = _catalog_target_ordinal(item)
    if cat_target is None:
        return 0
    return max(0, cat_target - target.ordinal)


def overshoot_penalty(
    item: TrajectorySearchItem,
    target: LevelRecord | None,
) -> float:
    """Graded penalty for aiming above the ask, inside the allowed window.

    The hard ceiling lives in ``filter_vertical``; this only orders what
    survives it, so "Marketing Manager" outranks "Senior Marketing Manager"
    for someone who asked for Marketing Manager.
    """
    levels = target_overshoot_levels(item, target)
    if levels <= 0:
        return 0.0
    return levels * float(get_settings().trajectory_overshoot_penalty_per_level)


def filter_vertical(
    candidates: List[TrajectorySearchItem],
    start: LevelRecord,
    target: LevelRecord,
) -> List[TrajectorySearchItem]:
    """Keep same-track paths that land AT the Riser's stated target.

    Returns ``[]`` when nothing qualifies. It used to ``return out or
    candidates``, which handed back the whole unfiltered pool the moment the
    catalog had no row for the ask -- indistinguishable from running no filter
    at all, and the reason a "Marketing Analyst -> Marketing Manager in 2
    years" request could come back as three CMO paths. An empty result is the
    honest answer; the caller's confidence gate turns it into LLM generation.
    """
    max_overshoot = int(get_settings().trajectory_max_target_overshoot_levels)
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
        # Ceiling. Without this the check above is a floor only: every level
        # senior to the ask qualifies, so a CMO path is a "valid" answer to a
        # Marketing Manager question and wins on the skill leg (its longer
        # document mentions more of the Riser's skills).
        if target_overshoot_levels(item, target) > max_overshoot:
            continue
        out.append(item)
    return out


def filter_horizontal(
    candidates: List[TrajectorySearchItem],
    target: LevelRecord,
) -> List[TrajectorySearchItem]:
    """Keep paths landing in the target's track. ``[]`` when none do."""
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
    return out


def filter_lateral(
    candidates: List[TrajectorySearchItem],
    start: LevelRecord,
) -> List[TrajectorySearchItem]:
    """Keep same-track, same-ordinal paths. ``[]`` when none do."""
    out: List[TrajectorySearchItem] = []
    for item in candidates:
        cat_track = _catalog_target_track(item)
        if cat_track != start.track_id:
            continue
        cat_target_ord = _catalog_target_ordinal(item)
        if cat_target_ord is None or cat_target_ord == start.ordinal:
            out.append(item)
    return out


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
        # True => the catalog has no row for this ask at this level. The caller
        # routes to LLM generation instead of showing the unfiltered pool.
        emptied_by_filter=bool(candidates) and not filtered,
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
