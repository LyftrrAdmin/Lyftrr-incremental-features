"""Classify career movement from taxonomy-resolved levels and filter catalog candidates."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from enum import Enum
from typing import List, Literal, Optional

from ..config import get_settings
from ..observability import emit_json
from ..schemas import TrajectorySearchItem
from .taxonomy.loader import get_level_by_id, lookup_level
from .taxonomy.types import LevelRecord, ResolvedRoles

log = logging.getLogger("app.movement")


def level_seniority(level: LevelRecord | None) -> int | None:
    """Seniority for comparison, or None when unknown.

    The single accessor for seniority. Never read ``LevelRecord.ordinal`` for
    this: for synthetic levels it is an allocation counter assigned in synthesis
    insertion order (synthetic_level_writer._allocate_ordinal), so comparing it
    misorders every LLM-synthesized ladder.
    """
    if level is None:
        return None
    return level.seniority_rank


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
    s_rank = level_seniority(start)
    t_rank = level_seniority(target)
    if s_rank is None or t_rank is None:
        # Same ladder, unknown seniority: treat as forward movement so the
        # identity checks in filter_vertical still run. Returning UNKNOWN would
        # switch off every filter (filter_catalog_by_movement short-circuits).
        return Movement.VERTICAL
    if t_rank > s_rank:
        return Movement.VERTICAL
    if t_rank == s_rank:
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


def _catalog_start_seniority(item: TrajectorySearchItem) -> Optional[int]:
    lid = item.start_level_id or (item.document or {}).get("start_level_id")
    if lid:
        lv = get_level_by_id(str(lid))
        if lv:
            return level_seniority(lv)
    fuzzy = lookup_level_from_item_start(item)
    if fuzzy is not None:
        emit_json(log, logging.DEBUG, "movement.level_from_fuzzy_title", leg="start")
    return level_seniority(fuzzy)


def _catalog_target_seniority(item: TrajectorySearchItem) -> Optional[int]:
    lid = item.target_level_id or (item.document or {}).get("target_level_id")
    if lid:
        lv = get_level_by_id(str(lid))
        if lv:
            return level_seniority(lv)
    fuzzy = lookup_level_from_item_target(item)
    if fuzzy is not None:
        emit_json(log, logging.DEBUG, "movement.level_from_fuzzy_title", leg="target")
    return level_seniority(fuzzy)


def lookup_level_from_item_start(item: TrajectorySearchItem) -> LevelRecord | None:
    if item.start_title:
        return lookup_level(item.start_title)
    return None


def lookup_level_from_item_target(item: TrajectorySearchItem) -> LevelRecord | None:
    if item.target_title:
        return lookup_level(item.target_title)
    return None


def _catalog_target_track(item: TrajectorySearchItem) -> Optional[str]:
    lid = item.target_level_id or (item.document or {}).get("target_level_id")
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
    """How many seniority ranks the item's target sits ABOVE the stated target.

    0 when at/below the ask, or when either side's seniority is unknown -- an
    unresolved level must not be punished as if it were an overshoot.
    """
    target_rank = level_seniority(target)
    if target_rank is None:
        return 0
    cat_rank = _catalog_target_seniority(item)
    if cat_rank is None:
        return 0
    return max(0, cat_rank - target_rank)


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
    target_rank = level_seniority(target)
    start_rank = level_seniority(start)
    out: List[TrajectorySearchItem] = []
    for item in candidates:
        cat_track = _catalog_target_track(item)
        if cat_track and cat_track != start.track_id:
            continue
        if target_rank is None:
            # Unknown seniority degrades to exact-target-identity only:
            # strictly narrower, never wrong. Never fall back to `ordinal`.
            doc = item.document or {}
            lid = item.target_level_id or doc.get("target_level_id")
            if str(lid or "") != target.level_id:
                continue
            out.append(item)
            continue
        cat_start = _catalog_start_seniority(item)
        cat_target = _catalog_target_seniority(item)
        if cat_start is not None and start_rank is not None and cat_start > start_rank:
            continue
        if cat_target is not None and cat_target < target_rank:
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
        # Column first: the backfill script writes career_trajectories.
        # target_level_id, not the document JSONB, so a document-only read loses
        # the exact-identity fast path on every backfilled row.
        tid = item.target_level_id or (item.document or {}).get("target_level_id")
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
    """Keep same-track, same-seniority paths. ``[]`` when none do."""
    start_rank = level_seniority(start)
    out: List[TrajectorySearchItem] = []
    for item in candidates:
        cat_track = _catalog_target_track(item)
        if cat_track != start.track_id:
            continue
        cat_rank = _catalog_target_seniority(item)
        if cat_rank is None or cat_rank == start_rank:
            out.append(item)
    return out


@dataclass(frozen=True)
class MovementFilterResult:
    """Filtered candidates, plus whether any filter actually ran.

    ``unfiltered_passthrough`` is True when the movement could not be resolved
    well enough to filter at all and non-empty candidates were handed back
    untouched. That is indistinguishable from "these all matched", and serving
    it is precisely the bug this module exists to remove -- so the caller's
    confidence gate treats it as insufficient and routes to LLM generation.
    """

    items: List[TrajectorySearchItem]
    unfiltered_passthrough: bool


def classify_catalog_by_movement(
    candidates: List[TrajectorySearchItem],
    movement: Movement,
    roles: ResolvedRoles,
) -> MovementFilterResult:
    start, target = roles.start, roles.target
    passthrough = False
    if movement == Movement.UNKNOWN or not candidates:
        # Nothing was filtered. With no candidates that is harmless (the gate's
        # EMPTY_RETRIEVAL already covers it); with candidates it is a leak.
        filtered = candidates
        passthrough = bool(candidates)
    elif movement == Movement.VERTICAL and start and target:
        filtered = filter_vertical(candidates, start, target)
    elif movement == Movement.HORIZONTAL and target:
        filtered = filter_horizontal(candidates, target)
    elif movement == Movement.LATERAL and start:
        filtered = filter_lateral(candidates, start)
    else:
        # Movement known but the leg the branch needs is unresolved.
        filtered = candidates
        passthrough = True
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
        # True => no filter ran and the whole pool came back. Also routed to
        # LLM generation; see MovementFilterResult.
        unfiltered_passthrough=passthrough,
        start_level=start.level_id if start else None,
        target_level=target.level_id if target else None,
    )
    return MovementFilterResult(items=filtered, unfiltered_passthrough=passthrough)


def filter_catalog_by_movement(
    candidates: List[TrajectorySearchItem],
    movement: Movement,
    roles: ResolvedRoles,
) -> List[TrajectorySearchItem]:
    """Back-compat wrapper — items only (see ``classify_catalog_by_movement``)."""
    return classify_catalog_by_movement(candidates, movement, roles).items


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
    # Column first -- see filter_horizontal. A backfilled row read from the
    # document only scores 0 here and silently drops to the weaker +3
    # seniority tier below.
    tid = item.target_level_id or (item.document or {}).get("target_level_id")
    if tid and str(tid) == target.level_id:
        return 5.0
    cat_rank = _catalog_target_seniority(item)
    target_rank = level_seniority(target)
    if cat_rank is not None and target_rank is not None and cat_rank == target_rank:
        return 3.0
    return 0.0
