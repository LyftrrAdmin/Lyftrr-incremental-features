"""Pulse day-set generation and event-driven refresh."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from .phrase import phrase_insights
from .rank import rank_candidates
from .rules import build_candidates


async def generate_day_set(
    user_id: str,
    day_key: str,
    timezone: str,
    context: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Build, rank, and phrase up to 5 insights for a user/day."""
    ctx = dict(context or {})
    ctx.setdefault("dayKey", day_key)
    # user_id / timezone reserved for future personalization; keep signature stable.
    _ = (user_id, timezone)
    candidates = build_candidates(ctx, day_key=day_key)
    ranked = rank_candidates(candidates)
    return await phrase_insights(ranked)


async def refresh_for_event(
    user_id: str,
    event_type: str,
    entity_id: str,
    context: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, Any]]:
    """Regenerate a small insight set focused on a triggering event."""
    ctx = dict(context or {})
    if event_type in ("session.upcoming", "session.completed"):
        ctx.setdefault("upcomingSessionId", entity_id)
    elif event_type == "streak.milestone":
        try:
            ctx.setdefault("streakDays", int(entity_id))
        except (TypeError, ValueError):
            ctx.setdefault("streakDays", entity_id)
    elif event_type == "profile.updated":
        ctx.setdefault("nextStepLabel", "review your profile-aligned next step")

    day_key = str(ctx.get("dayKey") or "event")
    return await generate_day_set(
        user_id=user_id,
        day_key=day_key,
        timezone=str(ctx.get("timezone") or "Asia/Kolkata"),
        context=ctx,
    )
