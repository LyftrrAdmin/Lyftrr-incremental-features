"""LLM-first AI Impact (level + reasoning) for the trajectory summary card,
grounded in real skill-demand data, with deterministic fallback.

Mirrors the LLM-first / deterministic-fallback pattern used by
``trajectory_focus_llm.py`` (same ``llm_available()`` gate, same
``complete_with_schema_reflection`` + pydantic parser, same ``emit_json``
event shape).

One deliberate difference from focus curation: ``trajectory-summary.service.ts``
(the Node caller) documents this whole endpoint as a "supplementary detail
panel, not the main trajectory-generation path" with a "graceful-degrade"
contract — unconfigured, non-2xx, timeout, or malformed all degrade rather
than fail. Focus curation re-raises provider outages (timeouts/rate limits)
so its caller can react; this module intentionally does NOT re-raise on any
failure, including outages — every failure mode here falls back to the
existing catalog-projected ``aiImpact`` instead, matching that documented
contract.
"""

from __future__ import annotations

import json
import logging
from typing import Any, Dict, List, Literal, Optional, Tuple

from pydantic import BaseModel, Field, ValidationError

from ..llm.factory import get_chat_provider
from ..observability import emit_json
from .llm_availability import llm_available as _llm_available
from .llm_schema_reflect import (
    SchemaReflectionExhausted,
    complete_with_schema_reflection,
    format_validation_errors,
)

log = logging.getLogger("app.trajectory_ai_impact_llm")

# Matches the existing deterministic summary's own cap in trajectory_summary.py.
MAX_SUMMARY_LEN = 220

_SYSTEM = """You assess how much AI will impact ONE career trajectory, for a "Things to know" card.
Return ONLY JSON, no markdown fences, no commentary:
{
  "level": "low" | "medium" | "high",
  "reasoning": "1-2 sentences, <= 220 characters"
}
Rules:
- Base the level and reasoning ONLY on the target role and the provided skill list — never invent skills, numbers, or facts not given to you.
- The reasoning MUST name the ONE skill from the provided list that AI will impact the most (the skill AI can automate or substitute for most readily), and say briefly why — e.g. "Most AI-exposed skill: <name> — ...".
- When at least one provided skill is marked "in demand right now", weigh that demand signal when picking the most-impacted skill and mention it.
- If no provided skill is marked in demand, reason from the target role and skill mix alone — do not claim any skill is in demand.
- level must be exactly one of: low, medium, high.
"""


class _AiImpactOut(BaseModel):
    level: Literal["low", "medium", "high"]
    reasoning: str = Field(..., min_length=1, max_length=MAX_SUMMARY_LEN)


def _build_prompt(
    *,
    target_role: str,
    skills: List[Dict[str, Any]],
    demand_counts: Dict[str, int],
) -> str:
    lines = [f"Target role: {target_role or 'unknown'}", "Skills for this trajectory:"]
    for s in skills:
        skill_key = str(s.get("skill_key") or "")
        count = demand_counts.get(skill_key, 0)
        tag = (
            f"in demand right now ({count} recent searches)"
            if skill_key and count > 0
            else "no current demand signal"
        )
        name = s.get("name") or skill_key or "unknown skill"
        category = s.get("category") or "general"
        lines.append(f"- {name} ({category}) — {tag}")
    return "\n".join(lines)


def _make_parser() -> Any:
    def parse_and_validate(
        text: str,
    ) -> Tuple[bool, Optional[Dict[str, str]], List[str]]:
        try:
            raw = json.loads(text)
            model = _AiImpactOut.model_validate(raw)
        except json.JSONDecodeError as exc:
            return False, None, [f"json: {exc}"]
        except ValidationError as exc:
            return False, None, format_validation_errors(exc)
        value = {
            "level": model.level,
            "summary": model.reasoning.strip()[:MAX_SUMMARY_LEN],
        }
        return True, value, []

    return parse_and_validate


async def compute_ai_impact_llm_first(
    *,
    target_role: str,
    skills: List[Dict[str, Any]],
    demand_counts: Dict[str, int],
    fallback: Dict[str, str],
) -> Tuple[Dict[str, str], str]:
    """Return ``(aiImpact, source)``; ``source`` is ``"llm"`` or ``"deterministic_fallback"``.

    ``fallback`` is the existing catalog-projected ``{level, summary, detail}``
    dict from ``project_things_to_know`` — returned unchanged (with only
    ``level``/``summary`` overridden on success) whenever the LLM path is
    unavailable or fails for any reason.
    """
    if not skills or not _llm_available():
        emit_json(
            log,
            logging.INFO,
            "bff.trajectory_summary.ai_impact",
            source="deterministic_fallback",
            reason="no_skills" if not skills else "llm_unconfigured",
        )
        return fallback, "deterministic_fallback"

    messages = [
        {"role": "system", "content": _SYSTEM},
        {
            "role": "user",
            "content": _build_prompt(
                target_role=target_role, skills=skills, demand_counts=demand_counts
            ),
        },
    ]
    try:
        result, meta = await complete_with_schema_reflection(
            get_chat_provider(),
            messages,
            _make_parser(),
            temperature=0.2,
            event_prefix="bff.trajectory_summary.ai_impact_reflect",
        )
        demand_matches = sum(
            1
            for s in skills
            if demand_counts.get(str(s.get("skill_key") or ""), 0) > 0
        )
        emit_json(
            log,
            logging.INFO,
            "bff.trajectory_summary.ai_impact",
            source="llm",
            reflect_attempts=meta.attempts,
            reflected=meta.reflected,
            skill_count=len(skills),
            demand_matches=demand_matches,
        )
        return {**fallback, **result}, "llm"
    except SchemaReflectionExhausted as exc:
        emit_json(
            log,
            logging.WARNING,
            "bff.trajectory_summary.ai_impact",
            source="deterministic_fallback",
            reason="schema_reflect_exhausted",
            attempts=exc.attempts,
        )
        return fallback, "deterministic_fallback"
    except Exception as exc:  # noqa: BLE001 - intentional catch-all, see module docstring
        # Every failure mode (including provider timeouts/outages) degrades
        # to the existing catalog-projected content rather than failing the
        # trajectory summary request — this is a supplementary detail panel.
        emit_json(
            log,
            logging.WARNING,
            "bff.trajectory_summary.ai_impact",
            source="deterministic_fallback",
            reason="llm_error",
            error=str(exc),
        )
        return fallback, "deterministic_fallback"
