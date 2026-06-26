"""Validate BARS anchor ladders."""

from __future__ import annotations

from .schemas import BarsAnchor, BarsLadder


def validate_anchor_statement(anchor: BarsAnchor) -> str | None:
    """Return error message for a single anchor, or None if valid."""
    stmt = anchor.statement.strip()
    if len(stmt) < 12:
        return f"level {anchor.level} statement too short"
    if not stmt.lower().startswith("i can"):
        return f"level {anchor.level} must be behavioral (start with 'I can')"
    return None


def validate_bars_ladder(ladder: BarsLadder) -> list[str]:
    """Return validation error messages; empty list means valid."""
    errors: list[str] = []
    if len(ladder.anchors) != 3:
        errors.append("expected exactly 3 anchors for levels 1–3")
        return errors

    levels = sorted(a.level for a in ladder.anchors)
    if levels != [1, 2, 3]:
        errors.append("anchor levels must be 1, 2, and 3")

    seen: set[str] = set()
    lengths: list[tuple[int, int]] = []
    for anchor in ladder.anchors:
        err = validate_anchor_statement(anchor)
        if err:
            errors.append(err)
        stmt = anchor.statement.strip().lower()
        if stmt in seen:
            errors.append(f"duplicate anchor statement at level {anchor.level}")
        seen.add(stmt)
        lengths.append((anchor.level, len(anchor.statement.strip())))

    lengths.sort(key=lambda x: x[0])
    if len(lengths) == 3:
        l1, l2, l3 = (lengths[0][1], lengths[1][1], lengths[2][1])
        if not (l1 <= l2 <= l3):
            errors.append("anchors should increase in complexity (statement length monotonic)")

    return errors
