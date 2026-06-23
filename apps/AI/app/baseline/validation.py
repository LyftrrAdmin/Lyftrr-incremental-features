"""Validate BARS anchor ladders."""

from __future__ import annotations

from .schemas import BarsAnchor, BarsLadder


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
    for anchor in ladder.anchors:
        stmt = anchor.statement.strip().lower()
        if not stmt.startswith("i can"):
            errors.append(f"level {anchor.level} must be behavioral (start with 'I can')")
        if stmt in seen:
            errors.append(f"duplicate anchor statement at level {anchor.level}")
        seen.add(stmt)
        if len(anchor.statement.strip()) < 12:
            errors.append(f"level {anchor.level} statement too short")

    return errors
