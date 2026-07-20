"""Scoped stage recalculation for internal trajectory BFF."""

from __future__ import annotations

import copy
import json
import logging
from typing import Any, Dict, List, Optional

from ..config import get_settings
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from ..internal_trajectory_schemas import (
    PaceContext,
    ScopedRecalcEventContext,
    ScopedRecalcScope,
    ScopedRecalcTrigger,
)
from .bff_trajectory_catalog import ProfileFields
from .llm_availability import llm_available as _llm_available
from .trajectory_focus_curation import _infer_current_stage_number
from .trajectory_focus_llm import apply_focus_to_details_cache_async
from .trajectory_generation import _extract_json_object
from .trajectory_internal_errors import structured_http_error
from .trajectory_refinement import (
    _fallback_new_stage_content,
    _normalize_milestone,
    _normalize_skills,
    _set_stage_content,
)

log = logging.getLogger("app.trajectory_scoped_recalc")

_SCOPED_RECALC_SYSTEM = """You recalculate one stage of an existing Lyftrr career roadmap.
Return ONLY JSON:
{
  "stage": {
    "number": 1,
    "name": "stage name",
    "timelineLabel": "string",
    "milestones": [
      {
        "sortOrder": 1,
        "name": "string",
        "description": "string",
        "rationale": "string",
        "recommendedActions": ["action"],
        "careerValueInr": 400000
      }
    ],
    "skills": [{ "name": "skill" }]
  },
  "detailsCachePatch": {
    "skillGaps": [{ "name": "string", "criticality": "important" }]
  }
}
Keep milestone names stable when the trigger is milestone_done unless the event clearly requires replacement."""


def _norm_name(value: str) -> str:
    return value.strip().lower()


def _find_stage(
    stages: List[Dict[str, Any]],
    scope: ScopedRecalcScope,
) -> Optional[Dict[str, Any]]:
    if scope.stage_number is not None:
        for st in stages:
            if isinstance(st, dict) and int(st.get("number") or 0) == scope.stage_number:
                return st
    name = (scope.stage_name or "").strip()
    if name:
        key = _norm_name(name)
        for st in stages:
            if isinstance(st, dict) and _norm_name(str(st.get("name") or "")) == key:
                return st
    return None


def _build_scoped_prompt(
    profile: ProfileFields,
    stage: Dict[str, Any],
    trigger: ScopedRecalcTrigger,
    event_context: Optional[ScopedRecalcEventContext],
) -> str:
    lines = [
        "Profile:",
        f"- Current role: {profile.current_role or 'unknown'}",
        f"- Target role: {profile.target_role or 'unknown'}",
        f"- Industry: {profile.industry or 'Technology'}",
        f"\nTrigger: {trigger}",
        f"\nStage to recalculate:",
        f"- Number: {stage.get('number')}",
        f"- Name: {stage.get('name')}",
        f"- Timeline: {stage.get('timelineLabel')}",
    ]
    ms = stage.get("milestones") or []
    if isinstance(ms, list):
        lines.append("Milestones:")
        for m in ms[:6]:
            if isinstance(m, dict):
                lines.append(
                    f"  - {m.get('name')} (status={m.get('status', 'not_started')})"
                )
    if event_context is not None:
        if event_context.milestone_name:
            lines.append(f"\nEvent milestone: {event_context.milestone_name}")
        if event_context.skill_name:
            lines.append(f"Event skill: {event_context.skill_name}")
        if event_context.session_id:
            lines.append(f"Event session: {event_context.session_id}")
    return "\n".join(lines)


def _apply_scoped_fallback(
    profile: ProfileFields,
    stage: Dict[str, Any],
    trigger: ScopedRecalcTrigger,
    event_context: Optional[ScopedRecalcEventContext],
) -> Dict[str, Any]:
    stage_number = int(stage.get("number") or 1)
    stage_name = str(stage.get("name") or f"Stage {stage_number}")
    milestones, skills = _fallback_new_stage_content(stage_name, stage_number, profile)

    if trigger == "milestone_done" and event_context and event_context.milestone_name:
        completed = event_context.milestone_name.strip()
        existing = [
            m for m in (stage.get("milestones") or []) if isinstance(m, dict)
        ]
        open_ms = [
            m
            for m in existing
            if str(m.get("status") or "not_started").lower() not in {"done", "completed"}
        ]
        if open_ms:
            milestones = [_normalize_milestone(m, i + 1) for i, m in enumerate(open_ms[:4])]
        elif completed:
            milestones.insert(
                0,
                _normalize_milestone(
                    {
                        "name": f"Build on: {completed}",
                        "description": f"Follow-up actions after completing {completed}.",
                        "rationale": "Maintain momentum after milestone completion.",
                        "recommendedActions": [
                            f"Document learnings from {completed}",
                            "Share outcomes with your manager",
                        ],
                    },
                    1,
                ),
            )

    updated = copy.deepcopy(stage)
    _set_stage_content(updated, milestones, skills, replace=True)
    return updated


async def _recalc_with_llm(
    profile: ProfileFields,
    stage: Dict[str, Any],
    trigger: ScopedRecalcTrigger,
    event_context: Optional[ScopedRecalcEventContext],
) -> Optional[Dict[str, Any]]:
    chat = get_chat_provider()
    prompt = _build_scoped_prompt(profile, stage, trigger, event_context)
    messages = [
        {"role": "system", "content": _SCOPED_RECALC_SYSTEM},
        {"role": "user", "content": prompt},
    ]
    text = await chat.complete(messages, temperature=0.3)
    raw = _extract_json_object(text)
    stage_out = raw.get("stage")
    if not isinstance(stage_out, dict):
        return None
    milestones_in = stage_out.get("milestones") or []
    milestones = [
        _normalize_milestone(m, i + 1)
        for i, m in enumerate(milestones_in[:8])
        if isinstance(m, dict)
    ]
    skills = _normalize_skills(stage_out.get("skills"))
    updated = copy.deepcopy(stage)
    updated["name"] = str(stage_out.get("name") or updated.get("name") or "")[:200]
    updated["timelineLabel"] = str(
        stage_out.get("timelineLabel") or updated.get("timelineLabel") or ""
    )[:120]
    updated["number"] = int(stage_out.get("number") or updated.get("number") or 1)
    _set_stage_content(updated, milestones, skills, replace=True)
    patch = raw.get("detailsCachePatch")
    if not isinstance(patch, dict):
        patch = {}
    return {"stage": updated, "detailsCachePatch": patch}


async def scoped_recalc_stage(
    profile: ProfileFields,
    scope: ScopedRecalcScope,
    trigger: ScopedRecalcTrigger,
    current_trajectory: Dict[str, Any],
    event_context: Optional[ScopedRecalcEventContext] = None,
) -> Dict[str, Any]:
    """Recalculate one stage and return ``{ stage, detailsCachePatch }``."""
    stages_in = current_trajectory.get("stages") or []
    if not isinstance(stages_in, list) or not stages_in:
        raise structured_http_error(
            status_code=422,
            error_code="TRAJECTORY_EMPTY",
            message="currentTrajectory.stages is required",
            retryable=False,
        )

    stage = _find_stage(stages_in, scope)
    if stage is None:
        raise structured_http_error(
            status_code=422,
            error_code="INVALID_SCOPE",
            message="No stage matched the provided scope",
            retryable=False,
        )

    updated_stage: Dict[str, Any]
    details_patch: Dict[str, Any] = {}
    used_llm = False

    if _llm_available():
        try:
            llm_result = await _recalc_with_llm(profile, stage, trigger, event_context)
            if llm_result is not None:
                updated_stage = llm_result["stage"]
                details_patch = llm_result.get("detailsCachePatch") or {}
                used_llm = True
        except (ValueError, json.JSONDecodeError, KeyError, TimeoutError) as exc:
            emit_json(
                log,
                logging.WARNING,
                "bff.scoped_recalc",
                source="llm_failed",
                error=str(exc),
                trigger=trigger,
            )
            if "timeout" in str(exc).lower() or "rate" in str(exc).lower():
                raise structured_http_error(
                    status_code=503,
                    error_code="LLM_UNAVAILABLE",
                    message=str(exc),
                    retryable=True,
                ) from exc

    if not used_llm:
        updated_stage = _apply_scoped_fallback(profile, stage, trigger, event_context)
        emit_json(
            log,
            logging.INFO,
            "bff.scoped_recalc",
            source="fallback",
            trigger=trigger,
            stage_number=updated_stage.get("number"),
        )

    details_cache = current_trajectory.get("detailsCache") or {}
    if not isinstance(details_cache, dict):
        details_cache = {}
    merged_details = {**details_cache, **details_patch}

    pace = PaceContext(
        currentStageNumber=_infer_current_stage_number(stages_in, None),
        trajectoryProgressPct=0.0,
        sessionsCount=1 if trigger == "session_completed" else 0,
    )
    merged_details = await apply_focus_to_details_cache_async(
        stages_in,
        merged_details,
        profile=profile,
        pace=pace,
    )
    details_patch = {
        key: merged_details[key]
        for key in merged_details
        if key not in details_cache or merged_details[key] != details_cache.get(key)
    }
    for key in ("thisWeekActions", "thisMonthActions", "focusSource"):
        if key in merged_details:
            details_patch[key] = merged_details[key]

    emit_json(
        log,
        logging.INFO,
        "bff.scoped_recalc.done",
        trigger=trigger,
        stage_number=updated_stage.get("number"),
        used_llm=used_llm,
        provider=(get_settings().llm_chat_provider or "mock"),
    )
    return {"stage": updated_stage, "detailsCachePatch": details_patch}
