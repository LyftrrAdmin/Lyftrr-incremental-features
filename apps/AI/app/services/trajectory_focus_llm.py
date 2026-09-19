"""LLM-first monthly focus curation with deterministic fallback."""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional, Tuple

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from ..internal_trajectory_schemas import (
    FOCUS_ACTION_COUNT,
    MAX_ACTION_TEXT_LEN,
    PaceContext,
)
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from .bff_trajectory_catalog import ProfileFields
from .json_extract import extract_json_object
from .llm_schema_reflect import (
    SchemaReflectionExhausted,
    complete_with_schema_reflection,
    format_validation_errors,
)
from .llm_availability import llm_available as _llm_available
from .trajectory_focus_curation import (
    build_focus_candidates,
    curate_focus_actions,
    dual_write_focus_actions,
)

log = logging.getLogger("app.trajectory_focus_llm")

_FOCUS_SYSTEM = """You curate exactly three monthly focus actions for a career roadmap.
Return ONLY JSON:
{
  "actions": [
    {
      "candidateId": "exact id from candidate list",
      "action": "rewritten action text <= 200 chars",
      "stageName": "must match candidate",
      "stageNumber": 1
    }
  ]
}
Rules:
- Pick exactly 3 candidates by candidateId from the provided list.
- You may lightly rewrite action text for clarity; keep it concrete and actionable.
- stageName/stageNumber must match the chosen candidate.
- Prefer current-stage and in-progress milestones; respect urgency if time remaining is short.
"""


class _FocusActionOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    candidate_id: str = Field(..., alias="candidateId")
    action: str = Field(..., max_length=MAX_ACTION_TEXT_LEN)
    stage_name: str = Field(..., alias="stageName", max_length=200)
    stage_number: int = Field(..., alias="stageNumber", ge=1)


class _FocusPayload(BaseModel):
    actions: List[_FocusActionOut] = Field(min_length=FOCUS_ACTION_COUNT)


def _build_focus_prompt(
    candidates: List[Dict[str, Any]],
    *,
    profile: ProfileFields,
    pace: Optional[PaceContext],
) -> str:
    lines = [
        "Profile:",
        f"- Current role: {profile.current_role or 'unknown'}",
        f"- Target role: {profile.target_role or 'unknown'}",
        f"- Industry: {profile.industry or 'Technology'}",
    ]
    if pace is not None:
        lines.extend(
            [
                "Pace:",
                f"- Current stage: {pace.current_stage_number}",
                f"- Progress pct: {pace.trajectory_progress_pct}",
                f"- Sessions count: {pace.sessions_count}",
                f"- Est completion months: {pace.est_completion_months}",
            ]
        )
    lines.append("Candidates (choose exactly 3 by candidateId):")
    for c in candidates:
        lines.append(
            f"- id={c.get('id')} stage={c.get('stageNumber')} "
            f"{c.get('stageName')}: {c.get('action')}"
        )
    return "\n".join(lines)


def _make_parser(candidates: List[Dict[str, Any]]):
    by_id = {str(c.get("id")): c for c in candidates}

    def parse_and_validate(
        text: str,
    ) -> Tuple[bool, Optional[List[Dict[str, Any]]], List[str]]:
        try:
            # Real Gemini wraps JSON in ```json fences; extract_json_object
            # tolerates that (raw json.loads here cost 3 failed attempts per
            # call and forced the deterministic fallback on every refresh).
            raw = extract_json_object(text)
            model = _FocusPayload.model_validate(raw)
        except ValidationError as exc:
            # Before ValueError: pydantic's ValidationError subclasses it.
            return False, None, format_validation_errors(exc)
        except ValueError as exc:
            return False, None, [f"json: {exc}"]

        errors: List[str] = []
        actions: List[Dict[str, Any]] = []
        seen: set[str] = set()
        for item in model.actions:
            cid = item.candidate_id.strip()
            if cid not in by_id:
                errors.append(f"actions: unknown candidateId {cid}")
                continue
            if cid in seen:
                errors.append(f"actions: duplicate candidateId {cid}")
                continue
            cand = by_id[cid]
            if int(item.stage_number) != int(cand.get("stageNumber") or 0):
                errors.append(
                    f"actions: stageNumber must match candidate {cid}"
                )
                continue
            if str(item.stage_name).strip().lower() != str(
                cand.get("stageName") or ""
            ).strip().lower():
                errors.append(f"actions: stageName must match candidate {cid}")
                continue
            seen.add(cid)
            actions.append(
                {
                    "action": item.action.strip()[:MAX_ACTION_TEXT_LEN],
                    "stageName": str(cand.get("stageName") or "")[:200],
                    "stageNumber": int(cand.get("stageNumber") or 1),
                }
            )
        if errors:
            return False, None, errors
        if len(actions) < FOCUS_ACTION_COUNT:
            return False, None, ["actions: need exactly 3 valid candidate picks"]
        return True, actions[:FOCUS_ACTION_COUNT], []

    return parse_and_validate


async def curate_focus_actions_llm_first(
    stages: List[Dict[str, Any]],
    *,
    profile: Optional[ProfileFields] = None,
    pace: Optional[PaceContext] = None,
    details_cache: Optional[Dict[str, Any]] = None,
) -> Tuple[List[Dict[str, Any]], str]:
    """Return ``(actions, focusSource)`` — LLM-first with deterministic fallback."""
    profile_fields = profile or ProfileFields()
    candidates = build_focus_candidates(stages, pace=pace, limit=12)

    if not candidates or not _llm_available():
        actions = curate_focus_actions(
            stages,
            profile=profile_fields,
            pace=pace,
            details_cache=details_cache,
        )
        emit_json(
            log,
            logging.INFO,
            "bff.focus.curate",
            focus_source="deterministic_fallback",
            reason="no_candidates_or_llm_unavailable",
            candidate_count=len(candidates),
        )
        return actions, "deterministic_fallback"

    messages = [
        {"role": "system", "content": _FOCUS_SYSTEM},
        {
            "role": "user",
            "content": _build_focus_prompt(
                candidates, profile=profile_fields, pace=pace
            ),
        },
    ]
    try:
        actions, meta = await complete_with_schema_reflection(
            get_chat_provider(),
            messages,
            _make_parser(candidates),
            temperature=0.25,
            event_prefix="bff.focus.reflect",
        )
        # Pad if somehow short (should not happen after validation).
        if len(actions) < FOCUS_ACTION_COUNT:
            pad = curate_focus_actions(
                stages,
                profile=profile_fields,
                pace=pace,
                details_cache=details_cache,
            )
            for item in pad:
                if len(actions) >= FOCUS_ACTION_COUNT:
                    break
                actions.append(item)
        emit_json(
            log,
            logging.INFO,
            "bff.focus.curate",
            focus_source="llm",
            reflect_attempts=meta.attempts,
            reflected=meta.reflected,
            candidate_count=len(candidates),
        )
        return actions[:FOCUS_ACTION_COUNT], "llm"
    except SchemaReflectionExhausted as exc:
        actions = curate_focus_actions(
            stages,
            profile=profile_fields,
            pace=pace,
            details_cache=details_cache,
        )
        emit_json(
            log,
            logging.WARNING,
            "bff.focus.curate",
            focus_source="deterministic_fallback",
            reason="schema_reflect_exhausted",
            attempts=exc.attempts,
        )
        return actions, "deterministic_fallback"
    except Exception as exc:
        msg = str(exc).lower()
        if "timeout" in msg or "rate" in msg or isinstance(exc, TimeoutError):
            raise
        actions = curate_focus_actions(
            stages,
            profile=profile_fields,
            pace=pace,
            details_cache=details_cache,
        )
        emit_json(
            log,
            logging.WARNING,
            "bff.focus.curate",
            focus_source="deterministic_fallback",
            reason="llm_error",
            error=str(exc),
        )
        return actions, "deterministic_fallback"


async def apply_focus_to_details_cache_async(
    stages: List[Dict[str, Any]],
    details_cache: Dict[str, Any],
    *,
    profile: Optional[ProfileFields] = None,
    pace: Optional[PaceContext] = None,
) -> Dict[str, Any]:
    """LLM-first focus dual-write into detailsCache."""
    actions, source = await curate_focus_actions_llm_first(
        stages,
        profile=profile,
        pace=pace,
        details_cache=details_cache,
    )
    out = dict(details_cache)
    out.update(dual_write_focus_actions(actions))
    out["focusSource"] = source
    return out
