"""Drift-aware full trajectory regeneration for internal BFF."""

from __future__ import annotations

import copy
import json
import logging
from typing import Any, Dict, List, Optional, Tuple

from pydantic import ValidationError

from ..config import get_settings
from ..derivation import enrich_milestones_payload
from ..internal_trajectory_schemas import DriftContext, PaceContext
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from .bff_trajectory_catalog import (
    ProfileFields,
    map_catalog_document_to_milestones_payload,
    milestones_payload_for_catalog_id,
)
from .llm_schema_reflect import (
    SchemaReflectionExhausted,
    complete_with_schema_reflection,
)
from .trajectory_change_summary import summarize_trajectory_changes
from .trajectory_focus_curation import _infer_current_stage_number
from .trajectory_focus_llm import apply_focus_to_details_cache_async
from .trajectory_generation import _extract_json_object
from .trajectory_internal_errors import structured_http_error
from .llm_availability import llm_available as _llm_available
from .trajectory_milestone_fallback import normalize_llm_milestones_payload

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
Honor completed milestones and acquired skills from drift context. Adjust future stages only.
Prefer catalog context when provided."""


def _build_drift_prompt(
    profile: ProfileFields,
    drift: DriftContext,
    current_trajectory: Dict[str, Any],
    *,
    catalog_snippet: str = "",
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
    if drift.current_stage_number is not None:
        lines.append(f"- Current stage number: {drift.current_stage_number}")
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
    if catalog_snippet:
        lines.append("\nCatalog context:\n" + catalog_snippet[:2500])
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


def _merge_details_cache_base(
    generated_details: Dict[str, Any],
    current_trajectory: Dict[str, Any],
) -> Dict[str, Any]:
    """Prefer current skillGaps/yearByYear when LLM omits or empties them."""
    current = current_trajectory.get("detailsCache") or {}
    if not isinstance(current, dict):
        current = {}
    out = dict(current)
    out.update(generated_details or {})
    for key in ("skillGaps", "yearByYear", "skillProgress"):
        gen_val = generated_details.get(key) if isinstance(generated_details, dict) else None
        cur_val = current.get(key)
        if (not gen_val) and cur_val:
            out[key] = cur_val
    return out


def _parse_drift_payload(
    text: str,
) -> Tuple[bool, Optional[Dict[str, Any]], List[str]]:
    try:
        raw = _extract_json_object(text)
    except (ValueError, json.JSONDecodeError, KeyError) as exc:
        return False, None, [str(exc)]
    if not isinstance(raw, dict):
        return False, None, ["root: expected JSON object"]
    normalized = normalize_llm_milestones_payload(raw)
    if normalized is None:
        return False, None, ["stages: non-empty list required"]
    return True, normalized, []


async def _load_catalog_snippet(catalog_id: str) -> str:
    try:
        from .trajectory_retrieval import fetch_trajectories_by_ids
        from ..db import get_pool

        pool = await get_pool()
        async with pool.acquire() as conn:
            by_id = await fetch_trajectories_by_ids(conn, [catalog_id])
        item = by_id.get(catalog_id)
        if item is None:
            return ""
        doc = dict(item.document or {})
        stages = doc.get("stages") or []
        titles: List[str] = []
        if isinstance(stages, list):
            for st in stages[:4]:
                if isinstance(st, dict):
                    titles.append(
                        str(st.get("title") or st.get("name") or "")[:80]
                    )
        return (
            f"title={doc.get('title') or ''} target={doc.get('target_role')} "
            f"stages={', '.join(t for t in titles if t)}"
        )
    except Exception:
        return ""


async def _regen_with_llm(
    profile: ProfileFields,
    drift: DriftContext,
    current_trajectory: Dict[str, Any],
    *,
    catalog_id: str,
) -> Tuple[Optional[Dict[str, Any]], int]:
    """Return ``(payload_or_none, reflect_attempts)``."""
    catalog_snippet = await _load_catalog_snippet(catalog_id)
    prompt = _build_drift_prompt(
        profile,
        drift,
        current_trajectory,
        catalog_snippet=catalog_snippet,
    )
    messages = [
        {"role": "system", "content": _DRIFT_REGEN_SYSTEM},
        {"role": "user", "content": prompt},
    ]
    try:
        payload, meta = await complete_with_schema_reflection(
            get_chat_provider(),
            messages,
            _parse_drift_payload,
            temperature=0.35,
            event_prefix="bff.drift_regen.reflect",
        )
        return payload, meta.attempts
    except SchemaReflectionExhausted as exc:
        emit_json(
            log,
            logging.WARNING,
            "bff.drift_regen",
            source="llm_reflect_exhausted",
            attempts=exc.attempts,
            errors=exc.errors[:10],
        )
        return None, exc.attempts
    except (ValueError, json.JSONDecodeError, KeyError, TimeoutError, ValidationError) as exc:
        raise exc


def _pace_for_drift(
    stages: List[Dict[str, Any]],
    drift: DriftContext,
) -> PaceContext:
    inferred = (
        drift.current_stage_number
        if drift.current_stage_number is not None
        else _infer_current_stage_number(stages, None)
    )
    return PaceContext(
        currentStageNumber=inferred,
        trajectoryProgressPct=drift.trajectory_progress_pct,
        sessionsCount=drift.sessions_since_last_run,
    )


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

    current_stages = current_trajectory.get("stages") or []
    if not isinstance(current_stages, list) or not current_stages:
        raise structured_http_error(
            status_code=422,
            error_code="TRAJECTORY_EMPTY",
            message="currentTrajectory.stages is required and must be non-empty",
            retryable=False,
        )

    payload: Optional[Dict[str, Any]] = None
    used_llm = False
    fallback_reason: Optional[str] = None
    reflect_attempts = 0

    if _llm_available():
        try:
            payload, reflect_attempts = await _regen_with_llm(
                profile,
                drift_context,
                current_trajectory,
                catalog_id=catalog_id,
            )
            used_llm = payload is not None
            if payload is None:
                fallback_reason = "schema_reflect_exhausted"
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
            fallback_reason = "llm_error"
            payload = None

    if payload is not None:
        try:
            payload = await enrich_milestones_payload(
                payload,
                catalog_trajectory_id=catalog_id,
                catalog_doc={},
                skill_proficiency=dict(profile.skill_proficiency or {}),
            )
        except Exception as exc:
            emit_json(
                log,
                logging.WARNING,
                "bff.drift_regen",
                source="enrich_failed",
                error=str(exc),
            )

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
        used_llm = False
        if not fallback_reason:
            fallback_reason = "catalog_fallback"
        emit_json(
            log,
            logging.INFO,
            "bff.drift_regen",
            source="catalog_fallback",
            catalog_trajectory_id=catalog_id,
            fallback_reason=fallback_reason,
        )

    payload = _merge_current_progress(payload, current_trajectory)
    details = payload.get("detailsCache") or {}
    if not isinstance(details, dict):
        details = {}
    details = _merge_details_cache_base(details, current_trajectory)
    stages = payload.get("stages") or []
    if not isinstance(stages, list):
        stages = []
    pace = _pace_for_drift(stages, drift_context)
    current_stage_inferred = int(pace.current_stage_number or 1)
    payload["detailsCache"] = await apply_focus_to_details_cache_async(
        stages,
        details,
        profile=profile,
        pace=pace,
    )

    summary = await summarize_trajectory_changes(
        current_trajectory,
        payload,
        trigger="drift",
        drift_context=drift_context,
        profile=profile,
    )
    payload["changeSummary"] = summary.get("changeSummary") or []
    payload["significant"] = bool(summary.get("significant"))

    emit_json(
        log,
        logging.INFO,
        "bff.drift_regen.done",
        catalog_trajectory_id=catalog_id,
        used_llm=used_llm,
        fallback_reason=fallback_reason,
        current_stage_inferred=current_stage_inferred,
        stage_count=len(stages),
        change_summary_count=len(payload["changeSummary"]),
        reflect_attempts=reflect_attempts,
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
    stages = payload.get("stages") or []
    if not isinstance(stages, list):
        stages = []
    pace = _pace_for_drift(stages, drift)
    details = payload.get("detailsCache") or {}
    if not isinstance(details, dict):
        details = {}
    from .trajectory_focus_curation import apply_focus_to_details_cache

    payload["detailsCache"] = apply_focus_to_details_cache(
        stages,
        details,
        profile=profile,
        pace=pace,
    )
    payload["changeSummary"] = []
    payload["significant"] = False
    return payload
