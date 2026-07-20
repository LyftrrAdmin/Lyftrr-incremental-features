"""Deterministic focus action curation for trajectory milestones payloads."""

from __future__ import annotations

import logging
from typing import TYPE_CHECKING, Any, Dict, List, Optional, Tuple

from ..observability import emit_json
from ..internal_trajectory_schemas import FOCUS_ACTION_COUNT, MAX_ACTION_TEXT_LEN, PaceContext

if TYPE_CHECKING:
    from .bff_trajectory_catalog import ProfileFields

log = logging.getLogger("app.trajectory_focus_curation")

_DONE_STATUSES = frozenset({"done", "completed"})
_IN_PROGRESS_STATUSES = frozenset({"in_progress", "inprogress", "started"})


def _norm_text(value: str) -> str:
    return value.strip().lower()


def _milestone_status(milestone: Dict[str, Any]) -> str:
    raw = milestone.get("status") or milestone.get("_prevStatus") or "not_started"
    return str(raw).strip().lower().replace("-", "_")


def _is_open_milestone(milestone: Dict[str, Any]) -> bool:
    return _milestone_status(milestone) not in _DONE_STATUSES


def _action_from_milestone(
    milestone: Dict[str, Any],
    stage_name: str,
    stage_number: int,
) -> str:
    actions = milestone.get("recommendedActions") or milestone.get("recommended_actions")
    if isinstance(actions, list):
        for item in actions:
            text = str(item).strip()
            if text:
                return text[:MAX_ACTION_TEXT_LEN]
    name = str(milestone.get("name") or "").strip()
    if name:
        return name[:MAX_ACTION_TEXT_LEN]
    return f"Progress milestone in {stage_name}"[:MAX_ACTION_TEXT_LEN]


def _infer_current_stage_number(
    stages: List[Dict[str, Any]],
    pace: Optional[PaceContext],
) -> int:
    if (
        pace is not None
        and pace.current_stage_number is not None
        and pace.current_stage_number >= 1
    ):
        return pace.current_stage_number
    for st in stages:
        if not isinstance(st, dict):
            continue
        ms = st.get("milestones") or []
        if not isinstance(ms, list):
            continue
        if any(_is_open_milestone(m) for m in ms if isinstance(m, dict)):
            return int(st.get("number") or 1)
    if stages and isinstance(stages[0], dict):
        return int(stages[0].get("number") or 1)
    return 1


def _score_candidate(
    *,
    stage_number: int,
    current_stage_number: int,
    milestone_status: str,
    trajectory_progress_pct: float,
    prefer_recommended: bool,
    sessions_count: int = 0,
    est_completion_months: Optional[int] = None,
) -> float:
    score = 100.0 - abs(stage_number - current_stage_number) * 20.0
    if milestone_status in _IN_PROGRESS_STATUSES:
        score += 30.0
    elif milestone_status in {"not_started", ""}:
        score += 10.0
    if prefer_recommended:
        score += 5.0

    expected_progress = min(100.0, current_stage_number * 25.0)
    if trajectory_progress_pct < expected_progress:
        if stage_number == current_stage_number:
            score += 15.0
    elif stage_number == current_stage_number + 1:
        score += 10.0

    if est_completion_months is not None and est_completion_months <= 6:
        if stage_number == current_stage_number:
            score += 12.0
    if sessions_count > 0 and stage_number == current_stage_number:
        score += min(10.0, float(sessions_count))
    return score


def _collect_ranked_candidates(
    stages: List[Dict[str, Any]],
    pace: Optional[PaceContext],
) -> List[Tuple[float, Dict[str, Any]]]:
    current_stage = _infer_current_stage_number(stages, pace)
    progress_pct = pace.trajectory_progress_pct if pace is not None else 0.0
    sessions_count = pace.sessions_count if pace is not None else 0
    est_months = pace.est_completion_months if pace is not None else None
    ranked: List[Tuple[float, Dict[str, Any]]] = []

    for st in stages:
        if not isinstance(st, dict):
            continue
        stage_name = str(st.get("name") or "").strip() or f"Stage {st.get('number') or 1}"
        stage_number = int(st.get("number") or 1)
        milestones = st.get("milestones") or []
        if not isinstance(milestones, list):
            continue
        for milestone in milestones:
            if not isinstance(milestone, dict) or not _is_open_milestone(milestone):
                continue
            status = _milestone_status(milestone)
            actions = milestone.get("recommendedActions") or milestone.get(
                "recommended_actions"
            )
            has_recommended = isinstance(actions, list) and any(
                str(a).strip() for a in actions
            )
            action_text = _action_from_milestone(milestone, stage_name, stage_number)
            score = _score_candidate(
                stage_number=stage_number,
                current_stage_number=current_stage,
                milestone_status=status,
                trajectory_progress_pct=progress_pct,
                prefer_recommended=has_recommended,
                sessions_count=sessions_count,
                est_completion_months=est_months,
            )
            mid = str(
                milestone.get("id")
                or milestone.get("sortOrder")
                or milestone.get("name")
                or action_text
            )
            ranked.append(
                (
                    score,
                    {
                        "id": f"s{stage_number}:{mid}"[:80],
                        "action": action_text,
                        "stageName": stage_name[:200],
                        "stageNumber": stage_number,
                    },
                )
            )
    ranked.sort(key=lambda item: item[0], reverse=True)
    return ranked


def build_focus_candidates(
    stages: List[Dict[str, Any]],
    *,
    pace: Optional[PaceContext] = None,
    limit: int = 12,
) -> List[Dict[str, Any]]:
    """Top open-milestone candidates for LLM focus curation (deterministic scorer)."""
    safe_stages = [s for s in stages if isinstance(s, dict)]
    ranked = _collect_ranked_candidates(safe_stages, pace)
    return [item[1] for item in ranked[: max(0, int(limit))]]


def _dedupe_actions(
    candidates: List[Dict[str, str]],
) -> List[Dict[str, str]]:
    seen: set[str] = set()
    out: List[Dict[str, str]] = []
    for item in candidates:
        key = _norm_text(str(item.get("action") or ""))
        if not key or key in seen:
            continue
        seen.add(key)
        out.append(item)
    return out


def _fallback_actions(
    stages: List[Dict[str, Any]],
    profile: "ProfileFields",
    pace: Optional[PaceContext],
) -> List[Dict[str, str]]:
    current_stage = _infer_current_stage_number(stages, pace)
    stage_name = f"Stage {current_stage}"
    for st in stages:
        if isinstance(st, dict) and int(st.get("number") or 0) == current_stage:
            stage_name = str(st.get("name") or stage_name).strip() or stage_name
            break
    target = profile.target_role.strip() or "your target role"
    return [
        {
            "action": f"Review progress on {stage_name}"[:MAX_ACTION_TEXT_LEN],
            "stageName": stage_name[:200],
            "stageNumber": current_stage,
        },
        {
            "action": f"Block focus time for your top milestone in {stage_name}"[
                :MAX_ACTION_TEXT_LEN
            ],
            "stageName": stage_name[:200],
            "stageNumber": current_stage,
        },
        {
            "action": f"Discuss next steps toward {target} with your manager"[
                :MAX_ACTION_TEXT_LEN
            ],
            "stageName": stage_name[:200],
            "stageNumber": current_stage,
        },
    ]


def curate_focus_actions(
    stages: List[Dict[str, Any]],
    *,
    profile: Optional["ProfileFields"] = None,
    pace: Optional[PaceContext] = None,
    details_cache: Optional[Dict[str, Any]] = None,
) -> List[Dict[str, str]]:
    """Return exactly three ranked focus actions for the trajectory payload."""
    safe_stages = [s for s in stages if isinstance(s, dict)]
    ranked = _collect_ranked_candidates(safe_stages, pace)
    selected = _dedupe_actions([item[1] for item in ranked])

    if details_cache and isinstance(details_cache, dict):
        existing = details_cache.get("thisWeekActions") or []
        if isinstance(existing, list):
            for item in existing:
                if isinstance(item, dict) and str(item.get("action") or "").strip():
                    selected.insert(
                        0,
                        {
                            "action": str(item["action"]).strip()[:MAX_ACTION_TEXT_LEN],
                            "stageName": str(item.get("stageName") or "")[:200],
                            "stageNumber": int(item.get("stageNumber") or 1),
                        },
                    )
            selected = _dedupe_actions(selected)

    if profile is None:
        from .bff_trajectory_catalog import ProfileFields

        profile_fields = ProfileFields()
    else:
        profile_fields = profile
    while len(selected) < FOCUS_ACTION_COUNT:
        for fallback in _fallback_actions(safe_stages, profile_fields, pace):
            selected.append(fallback)
            selected = _dedupe_actions(selected)
            if len(selected) >= FOCUS_ACTION_COUNT:
                break
        if len(selected) < FOCUS_ACTION_COUNT:
            selected.append(
                {
                    "action": "Set one concrete outcome for this week"[:MAX_ACTION_TEXT_LEN],
                    "stageName": "Current focus",
                    "stageNumber": _infer_current_stage_number(safe_stages, pace),
                }
            )

    result = selected[:FOCUS_ACTION_COUNT]
    emit_json(
        log,
        logging.INFO,
        "bff.focus.curate",
        action_count=len(result),
        current_stage=_infer_current_stage_number(safe_stages, pace),
        candidate_count=len(ranked),
        used_fallback=len(ranked) < FOCUS_ACTION_COUNT,
    )
    return result


def dual_write_focus_actions(
    actions: List[Dict[str, Any]],
) -> Dict[str, List[Dict[str, Any]]]:
    """Dual-write identical focus rows for week/month transition."""
    cleaned: List[Dict[str, Any]] = []
    for item in actions[:FOCUS_ACTION_COUNT]:
        cleaned.append(
            {
                "action": str(item.get("action") or "")[:MAX_ACTION_TEXT_LEN],
                "stageName": str(item.get("stageName") or "")[:200],
                "stageNumber": int(item.get("stageNumber") or 1),
            }
        )
    return {"thisWeekActions": cleaned, "thisMonthActions": list(cleaned)}


def apply_focus_to_details_cache(
    stages: List[Dict[str, Any]],
    details_cache: Dict[str, Any],
    *,
    profile: Optional["ProfileFields"] = None,
    pace: Optional[PaceContext] = None,
    focus_source: str = "deterministic_fallback",
) -> Dict[str, Any]:
    """Populate ``detailsCache`` focus actions (deterministic path)."""
    out = dict(details_cache)
    actions = curate_focus_actions(
        stages,
        profile=profile,
        pace=pace,
        details_cache=details_cache,
    )
    dual = dual_write_focus_actions(actions)
    out.update(dual)
    out["focusSource"] = focus_source
    return out
