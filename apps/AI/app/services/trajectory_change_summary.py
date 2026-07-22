"""Attribute-then-generate What Changed summarizer with schema reflection."""

from __future__ import annotations

import json
import logging
from typing import Any, Dict, List, Literal, Optional, Tuple

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from ..internal_trajectory_schemas import (
    MAX_CHANGE_SUMMARY_LINES,
    MAX_CHANGE_SUMMARY_LINE_LEN,
    MAX_CHANGE_SUMMARY_RATIONALE_LEN,
    ChangeSummaryLine,
)
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from .llm_schema_reflect import (
    SchemaReflectionExhausted,
    complete_with_schema_reflection,
    format_validation_errors,
)
from .llm_availability import llm_available as _llm_available
from .trajectory_change_facts import ChangeFact, extract_trajectory_change_facts

log = logging.getLogger("app.trajectory_change_summary")

ChangeTrigger = Literal["refine", "drift"]

_SUMMARY_SYSTEM = """You phrase grounded career-roadmap change bullets.
Return ONLY JSON:
{
  "lines": [
    {
      "line": "short user-facing change <= 160 chars",
      "rationale": "why this changed <= 200 chars",
      "category": "skill_gap|milestone|stage|salary|timeline|skills|other",
      "factIds": ["exact fact id from the provided list"]
    }
  ],
  "significant": true
}
Rules:
- Use ONLY the provided facts. Every line must cite one or more factIds from the list.
- Max 5 lines. Prefer the most user-visible changes.
- Do not invent salary, stage counts, or milestone names not present in facts.
"""


class _SummaryPayload(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    lines: List[ChangeSummaryLine] = Field(default_factory=list)
    significant: bool = True


def _template_lines(facts: List[ChangeFact]) -> List[ChangeSummaryLine]:
    out: List[ChangeSummaryLine] = []
    for fact in facts[:MAX_CHANGE_SUMMARY_LINES]:
        out.append(
            ChangeSummaryLine(
                line=fact.human_line()[:MAX_CHANGE_SUMMARY_LINE_LEN],
                rationale="Derived from structural trajectory diff",
                category=fact.category,
                factIds=[fact.id],
            )
        )
    return out


def _filter_grounded(
    lines: List[ChangeSummaryLine],
    fact_ids: set[str],
) -> List[ChangeSummaryLine]:
    kept: List[ChangeSummaryLine] = []
    for line in lines:
        ids = [fid for fid in line.fact_ids if fid in fact_ids]
        if not ids:
            continue
        kept.append(
            ChangeSummaryLine(
                line=line.line[:MAX_CHANGE_SUMMARY_LINE_LEN],
                rationale=(line.rationale or "")[:MAX_CHANGE_SUMMARY_RATIONALE_LEN],
                category=line.category,
                factIds=ids,
            )
        )
        if len(kept) >= MAX_CHANGE_SUMMARY_LINES:
            break
    return kept


def _parse_summary(text: str) -> Tuple[bool, Optional[_SummaryPayload], List[str]]:
    try:
        raw = json.loads(text)
        if not isinstance(raw, dict):
            return False, None, ["root: expected JSON object"]
        model = _SummaryPayload.model_validate(raw)
        return True, model, []
    except json.JSONDecodeError as exc:
        return False, None, [f"json: {exc}"]
    except ValidationError as exc:
        return False, None, format_validation_errors(exc)


async def summarize_trajectory_changes(
    before: Dict[str, Any],
    after: Dict[str, Any],
    *,
    trigger: ChangeTrigger,
    refinement_request: Optional[Dict[str, Any]] = None,
    drift_context: Optional[Any] = None,
    profile: Optional[Any] = None,
) -> Dict[str, Any]:
    """Return ``{ changeSummary, significant }`` grounded in structural facts."""
    facts = extract_trajectory_change_facts(before, after)
    if not facts:
        emit_json(
            log,
            logging.INFO,
            "bff.change_summary",
            source="empty_facts",
            trigger=trigger,
        )
        return {"changeSummary": [], "significant": False}

    fact_ids = {f.id for f in facts}
    if not _llm_available():
        lines = _template_lines(facts)
        return {
            "changeSummary": [ln.model_dump(by_alias=True) for ln in lines],
            "significant": True,
        }

    fact_block = "\n".join(
        f"- {f.id} [{f.category}]: {json.dumps(f.payload, ensure_ascii=False)}"
        for f in facts
    )
    user_lines = [
        f"Trigger: {trigger}",
        "Facts:",
        fact_block,
    ]
    if refinement_request:
        user_lines.append(
            "Refinement request:\n"
            + json.dumps(refinement_request, ensure_ascii=False)[:1200]
        )
    if drift_context is not None:
        try:
            dump = drift_context.model_dump(by_alias=True)
        except Exception:
            dump = str(drift_context)
        user_lines.append(
            "Drift context:\n" + json.dumps(dump, ensure_ascii=False, default=str)[:1200]
        )
    if profile is not None:
        try:
            role = getattr(profile, "target_role", None) or ""
            user_lines.append(f"Target role: {role}")
        except Exception:
            pass

    messages = [
        {"role": "system", "content": _SUMMARY_SYSTEM},
        {"role": "user", "content": "\n".join(user_lines)},
    ]

    try:
        payload, meta = await complete_with_schema_reflection(
            get_chat_provider(),
            messages,
            _parse_summary,
            temperature=0.2,
            event_prefix="bff.change_summary.reflect",
        )
        grounded = _filter_grounded(payload.lines, fact_ids)
        if not grounded:
            grounded = _template_lines(facts)
            significant = True
            source = "llm_ungrounded_fallback"
        else:
            significant = bool(payload.significant)
            source = "llm"
        emit_json(
            log,
            logging.INFO,
            "bff.change_summary",
            source=source,
            trigger=trigger,
            fact_count=len(facts),
            line_count=len(grounded),
            reflect_attempts=meta.attempts,
            reflected=meta.reflected,
        )
        return {
            "changeSummary": [ln.model_dump(by_alias=True) for ln in grounded],
            "significant": significant if grounded else False,
        }
    except SchemaReflectionExhausted as exc:
        lines = _template_lines(facts)
        emit_json(
            log,
            logging.WARNING,
            "bff.change_summary",
            source="template_after_reflect",
            trigger=trigger,
            attempts=exc.attempts,
            error_count=len(exc.errors),
        )
        return {
            "changeSummary": [ln.model_dump(by_alias=True) for ln in lines],
            "significant": True,
        }
    except Exception as exc:
        msg = str(exc).lower()
        if "timeout" in msg or "rate" in msg or isinstance(exc, TimeoutError):
            raise
        lines = _template_lines(facts)
        emit_json(
            log,
            logging.WARNING,
            "bff.change_summary",
            source="template_on_error",
            trigger=trigger,
            error=str(exc),
        )
        return {
            "changeSummary": [ln.model_dump(by_alias=True) for ln in lines],
            "significant": True,
        }
