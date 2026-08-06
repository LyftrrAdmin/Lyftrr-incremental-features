"""Unit tests for Pulse candidate rules and ranking."""

from __future__ import annotations

from app.pulse.rank import rank_candidates, score_candidate
from app.pulse.rules import build_candidates


def test_build_candidates_includes_eight_type_coverage() -> None:
    candidates = build_candidates(
        {
            "dayKey": "2026-07-21",
            "upcomingSessionId": "sess-1",
            "streakDays": 7,
            "skillGaps": [{"name": "System Design"}],
            "mentorId": "mentor-9",
            "milestoneName": "Ship portfolio",
            "progressPct": 42,
            "nextStepLabel": "finish the design doc",
        },
        day_key="2026-07-21",
    )
    types = {c["insightType"] for c in candidates}
    assert "session_prep" in types
    assert "streak_celebration" in types
    assert "resource_recommendation" in types
    assert "match_suggestion" in types
    assert "milestone_alert" in types
    assert "progress_summary" in types
    assert "next_step_guidance" in types
    assert "nudge" in types


def test_build_candidates_session_prep_content_shape() -> None:
    candidates = build_candidates(
        {"upcomingSessionId": "abc", "dayKey": "d1"},
        day_key="d1",
    )
    session = next(c for c in candidates if c["insightType"] == "session_prep")
    content = session["content"]
    assert session["triggeringEventId"] == "session:abc:d1"
    assert set(content.keys()) == {
        "title",
        "description",
        "rationale",
        "ctaUrl",
        "ctaLabel",
    }
    assert content["ctaUrl"] == "/sessions/abc"


def test_rank_candidates_returns_top_five_diverse() -> None:
    candidates = build_candidates(
        {
            "dayKey": "2026-07-21",
            "upcomingSessionId": "sess-1",
            "streakDays": 14,
            "skillGaps": ["Python"],
            "mentorId": "m1",
            "milestoneName": "Cert",
            "progressPct": 10,
        }
    )
    ranked = rank_candidates(candidates, limit=5)
    assert len(ranked) <= 5
    assert ranked[0]["insightType"] == "session_prep"
    assert score_candidate(ranked[0]) >= score_candidate(ranked[-1])
    types = [c["insightType"] for c in ranked]
    assert len(types) == len(set(types))


def test_minimal_context_still_returns_guidance() -> None:
    candidates = build_candidates({}, day_key="2026-07-21")
    types = {c["insightType"] for c in candidates}
    assert "next_step_guidance" in types
    assert "nudge" in types
