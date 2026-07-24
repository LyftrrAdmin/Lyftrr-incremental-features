"""Deterministic candidate builders for the eight Pulse insight types."""

from __future__ import annotations

from typing import Any, Dict, List


def _content(
    title: str,
    description: str,
    rationale: str,
    cta_url: str,
    cta_label: str,
) -> Dict[str, str]:
    return {
        "title": title,
        "description": description,
        "rationale": rationale,
        "ctaUrl": cta_url,
        "ctaLabel": cta_label,
    }


def _insight(
    insight_type: str,
    triggering_event_id: str,
    content: Dict[str, str],
) -> Dict[str, Any]:
    return {
        "insightType": insight_type,
        "triggeringEventId": triggering_event_id,
        "content": content,
    }


def build_candidates(context: Dict[str, Any], *, day_key: str = "") -> List[Dict[str, Any]]:
    """Build candidate insights from a context dict.

    Context keys (all optional): upcomingSessionId, streakDays, skillGaps,
    mentorId, milestoneName, progressPct, resourceTopic, nextStepLabel, dayKey.
    """
    day = str(context.get("dayKey") or day_key or "today")
    candidates: List[Dict[str, Any]] = []

    upcoming = context.get("upcomingSessionId")
    if upcoming:
        sid = str(upcoming)
        candidates.append(
            _insight(
                "session_prep",
                f"session:{sid}:{day}",
                _content(
                    "Prep for your upcoming session",
                    "Review your focus skills and jot down two questions for your Lifter.",
                    "You have a session scheduled soon.",
                    f"/sessions/{sid}",
                    "View session",
                ),
            )
        )

    streak_raw = context.get("streakDays")
    try:
        streak_days = int(streak_raw) if streak_raw is not None else 0
    except (TypeError, ValueError):
        streak_days = 0
    if streak_days >= 3:
        candidates.append(
            _insight(
                "streak_celebration",
                f"streak:{streak_days}:{day}",
                _content(
                    f"{streak_days}-day streak",
                    "Keep the momentum — one focused action today is enough.",
                    "Generated from your recent activity streak.",
                    "/dashboard",
                    "Continue",
                ),
            )
        )

    skill_gaps = context.get("skillGaps")
    if isinstance(skill_gaps, list) and skill_gaps:
        first = skill_gaps[0]
        skill_name = (
            first.get("name")
            if isinstance(first, dict)
            else str(first)
        )
        skill_name = (skill_name or "a focus skill").strip()
        candidates.append(
            _insight(
                "resource_recommendation",
                f"resource:{skill_name.lower().replace(' ', '-')}:{day}",
                _content(
                    f"Resource for {skill_name}",
                    f"Spend 20 minutes on a focused practice block for {skill_name}.",
                    "Recommended from your current skill gaps.",
                    "/dashboardrise",
                    "Open Rise",
                ),
            )
        )

    mentor_id = context.get("mentorId")
    if mentor_id:
        mid = str(mentor_id)
        candidates.append(
            _insight(
                "match_suggestion",
                f"match:{mid}:{day}",
                _content(
                    "A strong Lifter match is available",
                    "Review this mentor's profile and book a session if the fit feels right.",
                    "Suggested from your matching preferences and trajectory.",
                    f"/lifter/{mid}",
                    "View Lifter",
                ),
            )
        )

    milestone_name = context.get("milestoneName")
    if milestone_name:
        name = str(milestone_name).strip()
        candidates.append(
            _insight(
                "milestone_alert",
                f"milestone:{name.lower().replace(' ', '-')}:{day}",
                _content(
                    f"Milestone in focus: {name}",
                    "Mark progress on this milestone or book a session to unblock it.",
                    "Pulled from your active trajectory milestones.",
                    "/dashboardrise",
                    "Open milestone",
                ),
            )
        )

    progress_raw = context.get("progressPct")
    try:
        progress_pct = float(progress_raw) if progress_raw is not None else None
    except (TypeError, ValueError):
        progress_pct = None
    if progress_pct is not None:
        candidates.append(
            _insight(
                "progress_summary",
                f"progress:{int(progress_pct)}:{day}",
                _content(
                    f"You are {int(progress_pct)}% through your path",
                    "Review this week's actions and keep closing the nearest open milestone.",
                    "Summary based on your trajectory completion percentage.",
                    "/dashboardrise",
                    "View progress",
                ),
            )
        )

    next_step = context.get("nextStepLabel")
    next_label = str(next_step).strip() if next_step else "complete the next open milestone activity"
    candidates.append(
        _insight(
            "next_step_guidance",
            f"next_step:{day}",
            _content(
                "Take your next trajectory step",
                f"Open Rise and {next_label}.",
                "Daily guidance based on your active trajectory.",
                "/dashboardrise",
                "Open Rise",
            ),
        )
    )

    resource_topic = context.get("resourceTopic")
    if resource_topic and not (
        isinstance(skill_gaps, list) and skill_gaps
    ):
        topic = str(resource_topic).strip()
        candidates.append(
            _insight(
                "resource_recommendation",
                f"topic:{topic.lower().replace(' ', '-')}:{day}",
                _content(
                    f"Explore: {topic}",
                    f"A short deep-dive on {topic} can compound into this week's wins.",
                    "Suggested from your learning preferences.",
                    "/connect",
                    "Browse mentors",
                ),
            )
        )

    # Always offer a gentle nudge when nothing more specific fired, or as a soft second option.
    candidates.append(
        _insight(
            "nudge",
            f"nudge:{day}",
            _content(
                "A small action today beats waiting",
                "Pick one skill or milestone and spend fifteen focused minutes on it.",
                "General daily nudge to keep your trajectory moving.",
                "/dashboard",
                "Get started",
            ),
        )
    )

    return candidates
