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


def catalog_start_level(item: TrajectorySearchItem) -> LevelRecord | None:
    """The taxonomy level a catalog row STARTS from, or None.

    Column first, then the document JSONB, then a fuzzy title lookup -- the
    backfill writes ``career_trajectories.start_level_id``, not the document,
    so a document-only read loses the level on every backfilled row.
    """
    lid = item.start_level_id or (item.document or {}).get("start_level_id")
    if lid:
        lv = get_level_by_id(str(lid))
        if lv:
            return lv
    fuzzy = lookup_level_from_item_start(item)
    if fuzzy is not None:
        emit_json(log, logging.DEBUG, "movement.level_from_fuzzy_title", leg="start")
    return fuzzy


def catalog_target_level(item: TrajectorySearchItem) -> LevelRecord | None:
    """The taxonomy level a catalog row LANDS on, or None. See above."""
    lid = item.target_level_id or (item.document or {}).get("target_level_id")
    if lid:
        lv = get_level_by_id(str(lid))
        if lv:
            return lv
    fuzzy = lookup_level_from_item_target(item)
    if fuzzy is not None:
        emit_json(log, logging.DEBUG, "movement.level_from_fuzzy_title", leg="target")
    return fuzzy


def _catalog_start_seniority(item: TrajectorySearchItem) -> Optional[int]:
    return level_seniority(catalog_start_level(item))


def _catalog_target_seniority(item: TrajectorySearchItem) -> Optional[int]:
    return level_seniority(catalog_target_level(item))


def lookup_level_from_item_start(item: TrajectorySearchItem) -> LevelRecord | None:
    if item.start_title:
        return lookup_level(item.start_title)
    return None


def lookup_level_from_item_target(item: TrajectorySearchItem) -> LevelRecord | None:
    if item.target_title:
        return lookup_level(item.target_title)
    return None


def _catalog_target_track(item: TrajectorySearchItem) -> Optional[str]:
    lv = catalog_target_level(item)
    return lv.track_id if lv else None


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

    SCOPE: this is now the *fallback* overshoot charge only. The identity leg
    in ``bff_trajectory_catalog.score_trajectory_identity`` subsumes it
    whenever both the Riser's target and the candidate's target resolve to
    taxonomy levels -- and in that case the identity leg REPLACES the WRatio
    role base this penalty is subtracted from, so the two never both charge
    for the same overshoot. It survives because the WRatio fallback still
    needs an overshoot signal in the mixed case where the candidate's target
    resolves but the Riser's start does not.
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
    """Keep paths landing in the target's track, bounded by the overshoot window.

    A seniority check inside a *horizontal* filter reads as a contradiction.
    It is not. ``classify_movement`` returns HORIZONTAL for ANY
    ``start.track_id != target.track_id`` regardless of the seniority delta, so
    "Analyst -> Manager" (one rung, sideways) and "Analyst -> CMO" (three
    rungs, sideways) are the same value to it. The enum collapses two
    orthogonal dimensions -- track-changed and seniority-delta -- and keeps
    only the first. That is exactly why this filter had no bound to apply: the
    classification never handed it one. The bound below restores the discarded
    dimension at the point where it matters, without reworking the enum.

    The bound is RELATIVE to the stated target, never absolute: a Riser who
    asks for CMO still gets CMO paths. "CMO is filtered" is never a fact about
    the row, only about the row relative to the ask.

    The bound itself is the one ``filter_vertical`` applies, and it belongs
    here for the same reason. Without it this filter kept ANY row in
    the target's track at ANY seniority -- so on a horizontal move (which is
    how every IC->management transition classifies, the two ladders being
    different tracks) a "Marketing Analyst -> Chief Marketing Officer" row was
    a valid answer to a "Marketing Manager" ask. That it does not reproduce on
    the synthetic marketing fixture is luck: ``synthetic_track_id`` puts every
    role of a function on ONE track, so the move classifies VERTICAL there and
    the vertical ceiling catches it instead.

    Unknown seniority on either side skips the bound rather than rejecting --
    the same degradation rule ``filter_vertical`` uses; an unresolved level
    must not be punished as if it were an overshoot. The exact
    ``target_level_id`` match stays an unconditional fast path: a row landing
    exactly on the ask cannot be an overshoot of it.
    """
    max_overshoot = int(get_settings().trajectory_max_target_overshoot_levels)
    target_rank = level_seniority(target)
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
        if cat_track != target.track_id:
            continue
        if target_rank is not None and target_overshoot_levels(item, target) > max_overshoot:
            continue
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
