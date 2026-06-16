"""Drift-aware full trajectory regeneration for internal BFF."""

from __future__ import annotations

import copy
import json
import logging
from typing import Any, Dict, List, Optional

from ..config import get_settings
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from ..internal_trajectory_schemas import DriftContext, PaceContext
from .bff_trajectory_catalog import (
    ProfileFields,
    map_catalog_document_to_milestones_payload,
    milestones_payload_for_catalog_id,
)
from .trajectory_focus_curation import apply_focus_to_details_cache
from .trajectory_internal_errors import structured_http_error
from .trajectory_refinement import _llm_available
from .trajectory_generation import _extract_json_object

log = logging.getLogger("app.trajectory_drift")

_DRIFT_REGEN_SYSTEM = """You regenerate a career roadmap using drift metadata since the last run.
Return ONLY JSON with the same shape as generate-milestones:
{
  "stages": [ ... ],
  "detailsCache": {
    "skillGaps": [],
    "yearByYear": [],
    "skillProgress": [],
    "thisWeekActions": []
  }
}
Honor completed milestones and acquired skills from drift context. Adjust future stages only."""


def _build_drift_prompt(
    profile: ProfileFields,
    drift: DriftContext,
    current_trajectory: Dict[str, Any],
) -> str:
    lines = [
        "Profile:",
        f"- Current role: {profile.current_role or 'unknown'}",
        f"- Target role: {profile.target_role or 'unknown'}",
        f"- Industry: {profile.industry or 'Technology'}",
        f"- Years experience: {profile.years_experience}",
        "\nDrift context:",
        f"- Since generated at: {drift.since_generated_at or 'unknown'}",
        f"- Sessions since last run: {drift.sessions_since_last_run}",
        f"- Trajectory progress pct: {drift.trajectory_progress_pct}",
    ]
    if drift.milestones_completed:
        lines.append(
            "Completed milestones:\n"
            + "\n".join(f"- {name}" for name in drift.milestones_completed[:12])
        )
    if drift.skills_acquired:
        lines.append(
            "Acquired skills:\n"
            + "\n".join(f"- {name}" for name in drift.skills_acquired[:12])
        )
    if drift.stage_deltas:
        lines.append("Stage deltas:")
        for delta in drift.stage_deltas[:8]:
            lines.append(
                f"- Stage {delta.stage_number} {delta.stage_name}: "
                f"completed={delta.milestones_completed}, added={delta.milestones_added}"
            )

    stages = current_trajectory.get("stages") or []
    if isinstance(stages, list) and stages:
        lines.append("\nCurrent roadmap summary:")
        for st in stages[:6]:
            if not isinstance(st, dict):
                continue
            ms = st.get("milestones") or []
            names = [
                str(m.get("name") or "")
                for m in ms[:3]
                if isinstance(m, dict)
            ]
            lines.append(
                f"- Stage {st.get('number')}: {st.get('name')} | milestones: {', '.join(names) or '(none)'}"
            )
    return "\n".join(lines)


def _merge_current_progress(
    generated: Dict[str, Any],
    current_trajectory: Dict[str, Any],
) -> Dict[str, Any]:
    """Preserve milestone/skill status fields when present on the current payload."""
    current_stages = current_trajectory.get("stages") or []
    if not isinstance(current_stages, list):
        return generated

    by_stage_name: Dict[str, Dict[str, Any]] = {}
    for st in current_stages:
        if isinstance(st, dict):
            name = str(st.get("name") or "").strip().lower()
            if name:
                by_stage_name[name] = st

    out = copy.deepcopy(generated)
    stages = out.get("stages") or []
    if not isinstance(stages, list):
        return out

    for st in stages:
        if not isinstance(st, dict):
            continue
        current = by_stage_name.get(str(st.get("name") or "").strip().lower())
        if current is None:
            continue
        current_ms = {
            str(m.get("name") or "").strip().lower(): m
            for m in (current.get("milestones") or [])
            if isinstance(m, dict)
        }
        for milestone in st.get("milestones") or []:
            if not isinstance(milestone, dict):
                continue
            key = str(milestone.get("name") or "").strip().lower()
            prev = current_ms.get(key)
            if prev is None:
                continue
            for field in ("status", "_prevStatus", "_prevCompletionPercent"):
                if field in prev:
                    milestone[field] = prev[field]
    return out


async def _regen_with_llm(
    profile: ProfileFields,
    drift: DriftContext,
    current_trajectory: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    chat = get_chat_provider()
    prompt = _build_drift_prompt(profile, drift, current_trajectory)
    messages = [
        {"role": "system", "content": _DRIFT_REGEN_SYSTEM},
        {"role": "user", "content": prompt},
    ]
    text = await chat.complete(messages, temperature=0.35)
    raw = _extract_json_object(text)
    stages = raw.get("stages")
    details = raw.get("detailsCache")
    if not isinstance(stages, list) or not stages:
        return None
    if not isinstance(details, dict):
        details = {}
    return {"stages": stages, "detailsCache": details}


async def drift_regen_trajectory(
    profile: ProfileFields,
    catalog_trajectory_id: str,
    drift_context: DriftContext,
    current_trajectory: Dict[str, Any],
) -> Dict[str, Any]:
    """Regenerate a full milestones payload using drift metadata."""
    catalog_id = catalog_trajectory_id.strip()
    if not catalog_id:
        raise structured_http_error(
            status_code=422,
            error_code="INVALID_CATALOG_ID",
            message="catalogTrajectoryId is required",
            retryable=False,
        )

    payload: Optional[Dict[str, Any]] = None
    used_llm = False

    if _llm_available():
        try:
            payload = await _regen_with_llm(profile, drift_context, current_trajectory)
            used_llm = payload is not None
        except (ValueError, json.JSONDecodeError, KeyError, TimeoutError) as exc:
            emit_json(
                log,
                logging.WARNING,
                "bff.drift_regen",
                source="llm_failed",
                error=str(exc),
            )
            if "timeout" in str(exc).lower() or "rate" in str(exc).lower():
                raise structured_http_error(
                    status_code=503,
                    error_code="LLM_UNAVAILABLE",
                    message=str(exc),
                    retryable=True,
                ) from exc

    if payload is None:
        catalog_payload = await milestones_payload_for_catalog_id(catalog_id, profile)
        if catalog_payload is None:
            raise structured_http_error(
                status_code=404,
                error_code="CATALOG_NOT_FOUND",
                message="Catalog trajectory not found",
                retryable=False,
            )
        payload = catalog_payload
        emit_json(
            log,
            logging.INFO,
            "bff.drift_regen",
            source="catalog_fallback",
            catalog_trajectory_id=catalog_id,
        )

    payload = _merge_current_progress(payload, current_trajectory)
    details = payload.get("detailsCache") or {}
    if not isinstance(details, dict):
        details = {}
    pace = PaceContext(
        currentStageNumber=1,
        trajectoryProgressPct=drift_context.trajectory_progress_pct,
        sessionsCount=drift_context.sessions_since_last_run,
    )
    payload["detailsCache"] = apply_focus_to_details_cache(
        payload.get("stages") or [],
        details,
        profile=profile,
        pace=pace,
    )

    emit_json(
        log,
        logging.INFO,
        "bff.drift_regen.done",
        catalog_trajectory_id=catalog_id,
        used_llm=used_llm,
        provider=(get_settings().llm_chat_provider or "mock"),
        sessions_since_last_run=drift_context.sessions_since_last_run,
        milestones_completed=len(drift_context.milestones_completed),
    )
    return payload


def build_drift_prompt_text(
    profile: ProfileFields,
    drift: DriftContext,
    current_trajectory: Dict[str, Any],
) -> str:
    """Expose drift prompt construction for tests and observability."""
    return _build_drift_prompt(profile, drift, current_trajectory)


def map_catalog_with_drift_metadata(
    doc: Dict[str, Any],
    profile: ProfileFields,
    drift: DriftContext,
) -> Dict[str, Any]:
    """Synchronous helper for tests: catalog map + focus curation with drift pace."""
    payload = map_catalog_document_to_milestones_payload(doc, profile)
    pace = PaceContext(
        currentStageNumber=1,
        trajectoryProgressPct=drift.trajectory_progress_pct,
        sessionsCount=drift.sessions_since_last_run,
    )
    details = payload.get("detailsCache") or {}
    if not isinstance(details, dict):
        details = {}
    payload["detailsCache"] = apply_focus_to_details_cache(
        payload.get("stages") or [],
        details,
        profile=profile,
        pace=pace,
    )
    return payload
