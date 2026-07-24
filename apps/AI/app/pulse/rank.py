"""Score and rank Pulse insight candidates; return the top N."""

from __future__ import annotations

from typing import Any, Dict, List

_PRIORITY: Dict[str, int] = {
    "session_prep": 100,
    "milestone_alert": 90,
    "streak_celebration": 80,
    "match_suggestion": 70,
    "progress_summary": 60,
    "resource_recommendation": 50,
    "next_step_guidance": 40,
    "nudge": 10,
}

TOP_N = 5


def score_candidate(candidate: Dict[str, Any]) -> int:
    insight_type = str(candidate.get("insightType") or "")
    base = _PRIORITY.get(insight_type, 0)
    content = candidate.get("content") or {}
    # Prefer richer content (longer description) as a mild tie-breaker.
    desc_len = len(str(content.get("description") or ""))
    return base * 1000 + min(desc_len, 999)


def rank_candidates(
    candidates: List[Dict[str, Any]],
    *,
    limit: int = TOP_N,
) -> List[Dict[str, Any]]:
    """Return up to ``limit`` candidates ordered by score descending.

    Deduplicates by insightType so the day-set stays diverse.
    """
    scored = sorted(candidates, key=score_candidate, reverse=True)
    seen_types: set[str] = set()
    out: List[Dict[str, Any]] = []
    for c in scored:
        itype = str(c.get("insightType") or "")
        if itype in seen_types:
            continue
        seen_types.add(itype)
        out.append(c)
        if len(out) >= limit:
            break
    return out
