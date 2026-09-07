"""LLM-generated career trajectories when lexical retrieval returns nothing."""

from __future__ import annotations

import logging
import uuid
from datetime import date
from typing import Any, List, Optional, TYPE_CHECKING

from ..grounding.schemas import GroundedSalaryFacts
from ..grounding.salary_facts import gather_grounded_salary_facts
from ..grounding.trajectory_merge import (
    grounded_salary_prompt_block,
    merge_grounded_salary_into_document,
)
from ..llm.base import ChatProvider
from .json_extract import extract_json_object
from .skills.loader import get_skill_by_key, lookup_skill_key

if TYPE_CHECKING:
    from .trajectory_catalog_fallback import ProfileFallbackContext

log = logging.getLogger("app.trajectory_generation")

ALLOWED_TRANSITION_TYPES = frozenset(
    {
        "vertical_growth",
        "horizontal_pivot",
        "ic_to_management",
        "company_type_switch",
    }
)

ALLOWED_DIFFICULTIES = frozenset(
    {
        "easy",
        "moderate",
        "medium",
        "challenging",
        "hard",
        "very_hard",
        "expert",
        "low",
    }
)

_GEN_SYSTEM = """You author Lyftrr career trajectory catalog entries (JSON v2.0).
The object must match the same schema as seeded catalog items: include at minimum:
- version: "2.0"
- title, subtitle, trajectory_id (use null — the server will assign an id)
- industry, function, transition_type, career_stage, tags (array of strings)
- difficulty: one of easy, moderate, medium, challenging, hard, very_hard, expert
- embedding_text: one paragraph summarizing the path for search
- search_keywords: array of short phrases
- start_role: {
    title, alternate_titles[],
    salary_range_inr: { tier_1: {min,max,median}, tier_2: {min,max,median} } (INR integers),
    key_skills[{skill, skill_key (catalog key when known), proficiency_level}],
    experience_years_range{min,max}
  }
- target_role: same shape as start_role including salary_range_inr
- total_duration_months_min, total_duration_months_max
- roi_summary: {
    salary_growth_multiplier (number, e.g. 2.3),
    salary_dip_risk: { has_dip, estimated_dip_percentage, dip_duration_months, reason },
    career_capital_gained: [strings],
    market_demand_2026, automation_risk
  }
- stages: objects with stage_number, title, role_during_stage (string title only, never an object), objective,
  milestones[{milestone, typical_timeline_months, evidence}],
  skills_to_acquire[{skill_name, skill_key (catalog key when known), skill_category, how_to_acquire, proficiency_target}],
  blockers[{blocker, severity, why_it_happens, how_to_overcome}] (can be empty arrays if unknown).
  Choose the NUMBER of stages based on the actual effort required to close the gap between the start and
  target roles — do not default to a fixed count regardless of the transition. Use the level distance,
  years of experience, and skill/domain gap given in the prompt as your guide:
    * A small, adjacent move (same level, closely related skills, e.g. a lateral title change) needs 1–2 stages.
    * A typical single-level promotion or moderate skill-set change needs 2–3 stages.
    * A multi-level jump, a cross-functional pivot, or a transition requiring substantial new domain
      expertise needs 4–6 stages, each covering a distinct, meaningfully different phase of the journey.
  Every stage must represent real, non-redundant progress — never split one phase into multiple stages
  just to hit a target count, and never compress a genuinely multi-year, multi-skill transition into 2
  stages just for brevity. total_duration_months_max should scale consistently with the stage count and
  content (more/longer stages implies a longer total_duration_months_max, not a fixed range).
- data_confidence_score: 0.35
- source_attribution: ["AI-generated on demand"]
- india_context: { notice_period_impact: {}, regulatory_certifications: [] } if applicable; else minimal objects
- future_proofing, matching_profile: use compact plausible objects like other catalog entries

Use catalog skill keys in skill_key fields when they match (e.g. python, system_design, stakeholder_mgmt).
Infer start and target roles from the user's question. Prefer Indian tech industry context when relevant.
Respond with ONLY a single JSON object — no markdown fences, no commentary."""


def _extract_json_object(text: str) -> dict[str, Any]:
    return extract_json_object(text)


def _normalize_salary_tier(tier: Any) -> dict[str, int] | None:
    if not isinstance(tier, dict):
        return None
    lo = tier.get("min")
    hi = tier.get("max")
    med = tier.get("median")
    if lo is None or hi is None:
        return None
    lo_i = int(lo)
    hi_i = int(hi)
    med_i = int(med) if med is not None else int((lo_i + hi_i) // 2)
    return {"min": lo_i, "max": hi_i, "median": med_i}


def _normalize_role_salary(role: dict[str, Any]) -> None:
    sr = role.get("salary_range_inr")
    if not isinstance(sr, dict):
        return
    for tier_name in ("tier_1", "tier_2"):
        normalized = _normalize_salary_tier(sr.get(tier_name))
        if normalized:
            sr[tier_name] = normalized


def _coerce_difficulty(raw: str) -> str:
    d = (raw or "").strip().lower()
    if d in ALLOWED_DIFFICULTIES:
        if d in ("medium", "moderate"):
            return "moderate"
        if d in ("hard", "challenging"):
            return "challenging"
        if d in ("expert", "very_hard"):
            return "very_hard"
        if d == "low":
            return "easy"
        return d
    return "moderate"


def _tier2_median(role: dict[str, Any] | None) -> int | None:
    if not isinstance(role, dict):
        return None
    sr = role.get("salary_range_inr") or {}
    tier = sr.get("tier_2") or sr.get("tier_1") or {}
    med = tier.get("median")
    if med:
        return int(med)
    lo = tier.get("min")
    hi = tier.get("max")
    if lo and hi:
        return int((int(lo) + int(hi)) // 2)
    return None


def _attach_skill_keys_to_role(role: dict[str, Any]) -> None:
    for item in role.get("key_skills") or []:
        if not isinstance(item, dict):
            continue
        existing = item.get("skill_key")
        if existing and get_skill_by_key(str(existing)):
            continue
        skill_text = str(item.get("skill") or existing or "")
        resolved = lookup_skill_key(skill_text)
        if resolved:
            item["skill_key"] = resolved


def _finalize_document(
    raw: dict[str, Any],
    trajectory_id: str,
    *,
    stated_start_title: str = "",
) -> dict[str, Any]:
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
    if stated_start_title.strip():
        sr["title"] = stated_start_title.strip()[:200]
    tr = doc.get("target_role")
    if not isinstance(tr, dict) or not (tr.get("title") or "").strip():
        raise ValueError("target_role.title required")

    for role in (sr, tr):
        _normalize_role_salary(role)
        _attach_skill_keys_to_role(role)

    for stage in doc.get("stages") or []:
        if not isinstance(stage, dict):
            continue
        role = stage.get("role_during_stage")
        if isinstance(role, dict):
            stage["role_during_stage"] = str(
                role.get("title") or role.get("canonical_title") or role.get("name") or ""
            ).strip()
        for item in stage.get("skills_to_acquire") or []:
            if not isinstance(item, dict):
                continue
            existing = item.get("skill_key")
            if existing and get_skill_by_key(str(existing)):
                continue
            skill_text = str(item.get("skill_name") or item.get("skill") or existing or "")
            resolved = lookup_skill_key(skill_text)
            if resolved:
                item["skill_key"] = resolved

    prev_diff = doc.get("difficulty")
    doc["difficulty"] = _coerce_difficulty(str(prev_diff or ""))
    if not prev_diff or str(prev_diff).lower() not in ALLOWED_DIFFICULTIES:
        log.info("trajectory_generation.finalize difficulty_defaulted trajectory_id=%s", trajectory_id)

    roi = doc.get("roi_summary")
    if not isinstance(roi, dict):
        roi = {}
        doc["roi_summary"] = roi
    if roi.get("salary_growth_multiplier") is None:
        start_med = _tier2_median(sr)
        target_med = _tier2_median(tr)
        if start_med and target_med and start_med > 0:
            roi["salary_growth_multiplier"] = round(target_med / start_med, 2)
            log.info(
                "trajectory_generation.finalize roi_derived trajectory_id=%s multiplier=%s",
                trajectory_id,
                roi["salary_growth_multiplier"],
            )
        else:
            roi["salary_growth_multiplier"] = 1.5
            log.info("trajectory_generation.finalize roi_defaulted trajectory_id=%s", trajectory_id)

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


async def _maybe_grounded_salary_facts(
    start_title: str,
    target_title: str,
    industry: str,
) -> GroundedSalaryFacts | None:
    return await gather_grounded_salary_facts(
        start_title,
        target_title,
        industry=industry,
    )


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


async def generate_trajectory_document_grounded(
    user_question: str,
    chat: ChatProvider,
    *,
    start_role: str = "",
    target_role: str = "",
    industry: str = "",
) -> dict[str, Any]:
    """Generate catalog JSON with web-search-backed salary facts when enabled."""
    facts = await _maybe_grounded_salary_facts(
        start_role or user_question,
        target_role or user_question,
        industry,
    )
    user_content = f"Build one trajectory JSON for this request:\n{user_question.strip()}"
    if facts is not None:
        user_content = f"{user_content}\n\n{grounded_salary_prompt_block(facts)}"
    messages: List[dict] = [
        {"role": "system", "content": _GEN_SYSTEM},
        {"role": "user", "content": user_content},
    ]
    text = await chat.complete(messages, temperature=0.35)
    raw = _extract_json_object(text)
    tid = f"traj_gen_{uuid.uuid4().hex[:16]}"
    doc = _finalize_document(raw, tid, stated_start_title=start_role)
    if facts is not None:
        doc = merge_grounded_salary_into_document(doc, facts)
    return doc


def _profile_prompt(ctx: "ProfileFallbackContext") -> str:
    lines = [
        "Build one trajectory JSON for this user profile:",
        f"- Current role: {ctx.current_role or 'unknown'}",
        f"- Target role: {ctx.target_role or 'unknown'}",
        f"- Industry: {ctx.industry or 'infer from the current and target roles; do not assume Technology'}",
    ]
    if ctx.career_ambition:
        lines.append(f"- Career ambition: {ctx.career_ambition}")
    if ctx.movement_type:
        lines.append(f"- Stated career move: {ctx.movement_type}")
    if ctx.salary_dip_comfort:
        lines.append(f"- Salary dip comfort: {ctx.salary_dip_comfort}")
        if ctx.salary_dip_comfort == "not_at_all":
            lines.append(
                "Prefer paths with no salary dip "
                "(roi_summary.salary_dip_risk.has_dip=false)."
            )
        elif ctx.salary_dip_comfort == "short_term":
            lines.append(
                "If a salary dip is needed, keep dip_duration_months at most 12."
            )
    if ctx.movement is not None:
        lines.append(f"- Movement class: {ctx.movement.value}")
    if ctx.years_experience:
        lines.append(f"- Years of experience: {ctx.years_experience}")
    if ctx.level_distance is not None:
        lines.append(
            f"- Level distance between current and target role: {ctx.level_distance} "
            "(0 = same level/lateral, 1 = one promotion/step, 2+ = multi-level or major pivot — "
            "use this to size the number of stages per the system instructions, not a fixed default)."
        )
    if ctx.start_level_id:
        lines.append(f"- Start level id (taxonomy): {ctx.start_level_id}")
    if ctx.target_level_id:
        lines.append(f"- Target level id (taxonomy): {ctx.target_level_id}")
    if ctx.skill_keys and (ctx.start_level_id or ctx.target_level_id):
        labels: List[str] = []
        for key in ctx.skill_keys[:12]:
            rec = get_skill_by_key(key)
            labels.append(f"{key} ({rec.label})" if rec else key)
        lines.append(f"- Profile skill keys: {', '.join(labels)}")
        lines.append(
            "Include these skills (or closely related catalog keys) in start/target key_skills "
            "and stage skills_to_acquire where relevant."
        )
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
    return _finalize_document(
        raw, tid, stated_start_title=profile_ctx.current_role
    )


async def generate_trajectory_from_profile_grounded(
    user_question: str,
    chat: ChatProvider,
    *,
    profile_ctx: "ProfileFallbackContext",
) -> dict[str, Any]:
    """Profile-aware catalog generation with optional grounded salaries."""
    facts = await _maybe_grounded_salary_facts(
        profile_ctx.current_role,
        profile_ctx.target_role,
        profile_ctx.industry,
    )
    prompt = _profile_prompt(profile_ctx)
    if user_question.strip():
        prompt = f"{prompt}\n\nAdditional context:\n{user_question.strip()}"
    if facts is not None:
        prompt = f"{prompt}\n\n{grounded_salary_prompt_block(facts)}"
    messages: List[dict] = [
        {"role": "system", "content": _GEN_SYSTEM},
        {"role": "user", "content": prompt},
    ]
    text = await chat.complete(messages, temperature=0.35)
    raw = _extract_json_object(text)
    tid = f"traj_gen_{uuid.uuid4().hex[:16]}"
    doc = _finalize_document(
        raw, tid, stated_start_title=profile_ctx.current_role
    )
    if facts is not None:
        doc = merge_grounded_salary_into_document(doc, facts)
    return doc
