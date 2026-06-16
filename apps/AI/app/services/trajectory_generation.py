"""LLM-generated career trajectories when lexical retrieval returns nothing."""

from __future__ import annotations

import json
import re
import uuid
from datetime import date
from typing import Any, List, Optional, TYPE_CHECKING

from ..llm.base import ChatProvider

if TYPE_CHECKING:
    from .trajectory_catalog_fallback import ProfileFallbackContext

ALLOWED_TRANSITION_TYPES = frozenset(
    {
        "vertical_growth",
        "horizontal_pivot",
        "ic_to_management",
        "company_type_switch",
    }
)

_GEN_SYSTEM = """You author Lyftrr career trajectory catalog entries (JSON v2.0).
The object must match the same schema as seeded catalog items: include at minimum:
- version: "2.0"
- title, subtitle, trajectory_id (use null — the server will assign an id)
- industry, function, transition_type, career_stage, tags (array of strings)
- embedding_text: one paragraph summarizing the path for search
- search_keywords: array of short phrases
- start_role: { title, alternate_titles[], key_skills[{skill, proficiency_level}], experience_years_range{min,max} }
- target_role: { title, alternate_titles[], key_skills[{skill, proficiency_level}], experience_years_range{min,max} }
- total_duration_months_min, total_duration_months_max
- stages: 2–4 objects with stage_number, title, role_during_stage, objective,
  milestones[{milestone, typical_timeline_months, evidence}],
  skills_to_acquire[{skill_name, skill_category, how_to_acquire, proficiency_target}],
  blockers[{blocker, severity, why_it_happens, how_to_overcome}] (can be empty arrays if unknown)
- data_confidence_score: 0.35
- source_attribution: ["AI-generated on demand"]
- india_context: { notice_period_impact: {}, regulatory_certifications: [] } if applicable; else minimal objects
- roi_summary, future_proofing, matching_profile: use compact plausible objects like other catalog entries

Infer start and target roles from the user's question. Prefer Indian tech industry context when relevant.
Respond with ONLY a single JSON object — no markdown fences, no commentary."""


def _extract_json_object(text: str) -> dict[str, Any]:
    s = text.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", s)
    if fence:
        s = fence.group(1).strip()
    dec = json.JSONDecoder()
    i = 0
    while i < len(s) and s[i] != "{":
        i += 1
    if i >= len(s):
        raise ValueError("no JSON object start")
    obj, _ = dec.raw_decode(s[i:])
    if not isinstance(obj, dict):
        raise ValueError("root must be a JSON object")
    return obj


def _finalize_document(raw: dict[str, Any], trajectory_id: str) -> dict[str, Any]:
    today = date.today().isoformat()
    doc = dict(raw)
    doc["trajectory_id"] = trajectory_id
    doc["is_generated"] = True
    doc.setdefault("version", "2.0")
    doc.setdefault("created_date", today)
    doc.setdefault("last_updated", today)
    doc["data_confidence_score"] = float(doc.get("data_confidence_score") or 0.35)
    doc.setdefault(
        "source_attribution",
        ["AI-generated on demand"],
    )
    sr = doc.get("start_role")
    if not isinstance(sr, dict) or not (sr.get("title") or "").strip():
        raise ValueError("start_role.title required")
    tr = doc.get("target_role")
    if not isinstance(tr, dict) or not (tr.get("title") or "").strip():
        raise ValueError("target_role.title required")
    if not doc.get("title"):
        doc["title"] = f"{sr['title']} to {tr['title']}"
    tt = (doc.get("transition_type") or "").strip()
    if tt and tt not in ALLOWED_TRANSITION_TYPES:
        doc["transition_type"] = "horizontal_pivot"
    stages = doc.get("stages")
    if not isinstance(stages, list) or len(stages) < 1:
        raise ValueError("stages must be a non-empty array")
    et = (doc.get("embedding_text") or "").strip()
    if not et:
        doc["embedding_text"] = (
            f"Career trajectory from {sr.get('title')} toward {tr.get('title')}. {doc.get('subtitle') or ''}"
        ).strip()
    return doc


async def generate_trajectory_document(user_question: str, chat: ChatProvider) -> dict[str, Any]:
    """Ask the LLM for a full catalog JSON object; assigns a new ``traj_gen_*`` id."""
    messages: List[dict] = [
        {"role": "system", "content": _GEN_SYSTEM},
        {
            "role": "user",
            "content": f"Build one trajectory JSON for this request:\n{user_question.strip()}",
        },
    ]
    text = await chat.complete(messages, temperature=0.35)
    raw = _extract_json_object(text)
    tid = f"traj_gen_{uuid.uuid4().hex[:16]}"
    return _finalize_document(raw, tid)


def _profile_prompt(ctx: "ProfileFallbackContext") -> str:
    lines = [
        "Build one trajectory JSON for this user profile:",
        f"- Current role: {ctx.current_role or 'unknown'}",
        f"- Target role: {ctx.target_role or 'unknown'}",
        f"- Industry: {ctx.industry or 'Technology'}",
    ]
    if ctx.career_ambition:
        lines.append(f"- Career ambition: {ctx.career_ambition}")
    if ctx.movement is not None:
        lines.append(f"- Movement class: {ctx.movement.value}")
    if ctx.start_level_id:
        lines.append(f"- Start level id (taxonomy): {ctx.start_level_id}")
    if ctx.target_level_id:
        lines.append(f"- Target level id (taxonomy): {ctx.target_level_id}")
    if ctx.near_miss_titles:
        lines.append(
            "- Near-miss catalog paths (for differentiation): "
            + "; ".join(ctx.near_miss_titles[:6])
        )
    lines.append(
        "Set transition_type to one of: vertical_growth, horizontal_pivot, "
        "ic_to_management, company_type_switch."
    )
    return "\n".join(lines)


async def generate_trajectory_from_profile(
    user_question: str,
    chat: ChatProvider,
    *,
    profile_ctx: "ProfileFallbackContext",
) -> dict[str, Any]:
    """Generate catalog JSON from structured profile context (BFF product fallback)."""
    prompt = _profile_prompt(profile_ctx)
    if user_question.strip():
        prompt = f"{prompt}\n\nAdditional context:\n{user_question.strip()}"
    messages: List[dict] = [
        {"role": "system", "content": _GEN_SYSTEM},
        {"role": "user", "content": prompt},
    ]
    text = await chat.complete(messages, temperature=0.35)
    raw = _extract_json_object(text)
    tid = f"traj_gen_{uuid.uuid4().hex[:16]}"
    return _finalize_document(raw, tid)
