"""LLM-backed enrichment for in-place trajectory refinement."""

from __future__ import annotations

import json
import logging
from typing import Any, Dict, List, Optional, Tuple

from ..config import get_settings
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from .bff_trajectory_catalog import ProfileFields
from .trajectory_generation import _extract_json_object

log = logging.getLogger("app.trajectory_refinement")

_REFINE_ENRICH_SYSTEM = """You adjust an existing Lyftrr career roadmap based on user refinement requests.
Prefer Indian tech industry context when relevant.

Return ONLY a JSON object (no markdown) with this shape:
{
  "newStageContent": [
    {
      "stageName": "exact stage name from the request",
      "milestones": [
        {
          "name": "string max 200 chars",
          "description": "string max 300 chars",
          "rationale": "string max 280 chars",
          "recommendedActions": ["action 1", "action 2"],
          "careerValueInr": 400000
        }
      ],
      "skills": [{ "name": "skill name" }]
    }
  ],
  "freeTextUpdates": {
    "addMilestones": [
      {
        "stageName": "existing stage name",
        "milestone": {
          "name": "string",
          "description": "string",
          "rationale": "string",
          "recommendedActions": ["action"],
          "careerValueInr": 400000
        }
      }
    ],
    "addSkills": [{ "stageName": "string", "skillName": "string" }],
    "addSkillGaps": [{ "name": "string", "criticality": "important" | "critical" }],
    "thisWeekAction": {
      "action": "string max 200",
      "stageName": "string",
      "stageNumber": 1
    }
  }
}

Rules:
- For stages listed as needing content, provide 2-3 milestones and 2-4 skills each.
- For free-text requests, interpret intent: add milestones/skills to the most relevant stage(s), update skill gaps when new skills are implied, and provide one concrete this-week action.
- Do not remove or rename existing milestones unless the free text explicitly asks to replace them.
- Omit empty arrays when nothing applies."""

_SKILL_KEYWORDS: Tuple[Tuple[str, str], ...] = (
    ("leadership", "Leadership"),
    ("communication", "Communication"),
    ("stakeholder", "Stakeholder Management"),
    ("management", "People Management"),
    ("product", "Product Thinking"),
    ("negotiation", "Negotiation"),
    ("strategy", "Strategic Planning"),
    ("data", "Data Analysis"),
    ("python", "Python"),
    ("system design", "System Design"),
)


def _norm_name(value: str) -> str:
    return value.strip().lower()


def _stage_by_name(stages: List[Dict[str, Any]], name: str) -> Optional[Dict[str, Any]]:
    key = _norm_name(name)
    for st in stages:
        if isinstance(st, dict) and _norm_name(str(st.get("name") or "")) == key:
            return st
    return None


def _stage_needs_content(stage: Dict[str, Any]) -> bool:
    ms = stage.get("milestones")
    sk = stage.get("skills")
    has_ms = isinstance(ms, list) and len(ms) > 0
    has_sk = isinstance(sk, list) and len(sk) > 0
    return not (has_ms and has_sk)


def _default_milestone(
    name: str,
    description: str,
    rationale: str,
    sort_order: int,
) -> Dict[str, Any]:
    return {
        "sortOrder": sort_order,
        "name": name[:200],
        "description": description[:300],
        "rationale": rationale[:280],
        "recommendedActions": [
            "Discuss progress with your manager",
            "Block focus time weekly",
        ],
        "careerValueInr": 400_000,
    }


def _normalize_milestone(raw: Dict[str, Any], sort_order: int) -> Dict[str, Any]:
    actions_raw = raw.get("recommendedActions") or raw.get("recommended_actions") or []
    actions: List[str] = []
    if isinstance(actions_raw, list):
        actions = [str(a).strip()[:240] for a in actions_raw if str(a).strip()]
    if not actions:
        actions = ["Discuss progress with your manager", "Block focus time weekly"]
    value = raw.get("careerValueInr", raw.get("career_value_inr", 400_000))
    try:
        career_value = max(100_000, int(value))
    except (TypeError, ValueError):
        career_value = 400_000
    name = str(raw.get("name") or raw.get("milestone") or f"Milestone {sort_order}")[:200]
    desc = str(raw.get("description") or name)[:300]
    rationale = str(raw.get("rationale") or desc)[:280]
    return _default_milestone(name, desc, rationale, sort_order)


def _normalize_skills(raw: Any) -> List[Dict[str, str]]:
    if not isinstance(raw, list):
        return []
    out: List[Dict[str, str]] = []
    seen: set[str] = set()
    for item in raw:
        if isinstance(item, dict):
            nm = str(item.get("name") or item.get("skillName") or "").strip()
        else:
            nm = str(item).strip()
        if not nm:
            continue
        key = _norm_name(nm)
        if key in seen:
            continue
        seen.add(key)
        out.append({"name": nm[:200]})
    return out


def _infer_skills_for_stage(stage_name: str, profile: ProfileFields) -> List[Dict[str, str]]:
    text = f"{stage_name} {profile.target_role} {profile.career_ambition or ''}".lower()
    out: List[Dict[str, str]] = []
    seen: set[str] = set()
    for needle, label in _SKILL_KEYWORDS:
        if needle in text and label.lower() not in seen:
            seen.add(label.lower())
            out.append({"name": label})
    if not out and profile.target_role.strip():
        out.append({"name": f"{profile.target_role.strip()} Foundations"[:200]})
    if len(out) < 2:
        out.append({"name": "Execution & Delivery"})
    return out[:4]


def _fallback_new_stage_content(
    stage_name: str,
    stage_number: int,
    profile: ProfileFields,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, str]]]:
    sn = stage_name.strip() or f"Stage {stage_number}"
    target = profile.target_role.strip() or "your target role"
    milestones = [
        _default_milestone(
            f"Define success criteria for {sn}",
            f"Document 3 measurable outcomes for the {sn} phase toward {target}.",
            f"Clarity on {sn} objectives accelerates the transition to {target}.",
            1,
        ),
        _default_milestone(
            f"Deliver a visible outcome in {sn}",
            f"Ship one concrete result that demonstrates progress during {sn}.",
            f"Evidence during {sn} builds credibility for {target}.",
            2,
        ),
    ]
    return milestones, _infer_skills_for_stage(sn, profile)


def _extract_skill_keyword(text: str) -> Optional[str]:
    lower = text.lower()
    for needle, label in _SKILL_KEYWORDS:
        if needle in lower:
            return label
    return None


def _pick_stage_for_free_text(
    free_text: str,
    stages: List[Dict[str, Any]],
) -> Optional[Dict[str, Any]]:
    if not stages:
        return None
    lower = free_text.lower()
    for st in stages:
        if not isinstance(st, dict):
            continue
        name = str(st.get("name") or "")
        if name and _norm_name(name) in lower:
            return st
    return stages[0] if isinstance(stages[0], dict) else None


def _append_milestone(stage: Dict[str, Any], milestone: Dict[str, Any]) -> None:
    rows = list(stage.get("milestones") or [])
    if not isinstance(rows, list):
        rows = []
    names = {_norm_name(str(m.get("name") or "")) for m in rows if isinstance(m, dict)}
    nm = _norm_name(str(milestone.get("name") or ""))
    if nm and nm in names:
        return
    rows.append(_normalize_milestone(milestone, len(rows) + 1))
    stage["milestones"] = rows


def _append_skill(stage: Dict[str, Any], skill_name: str) -> None:
    nm = skill_name.strip()
    if not nm:
        return
    rows = list(stage.get("skills") or [])
    if not isinstance(rows, list):
        rows = []
    if any(_norm_name(str(s.get("name") or "")) == _norm_name(nm) for s in rows if isinstance(s, dict)):
        return
    rows.insert(0, {"name": nm[:200]})
    stage["skills"] = rows


def _append_skill_gap(details: Dict[str, Any], name: str, criticality: str = "important") -> None:
    nm = name.strip()
    if not nm:
        return
    gaps = list(details.get("skillGaps") or [])
    if not isinstance(gaps, list):
        gaps = []
    if any(_norm_name(str(g.get("name") or "")) == _norm_name(nm) for g in gaps if isinstance(g, dict)):
        return
    crit = criticality if criticality in {"important", "critical"} else "important"
    gaps.insert(0, {"name": nm[:200], "criticality": crit})
    details["skillGaps"] = gaps[:6]


def _set_stage_content(
    stage: Dict[str, Any],
    milestones: List[Dict[str, Any]],
    skills: List[Dict[str, str]],
    *,
    replace: bool,
) -> None:
    if replace or not stage.get("milestones"):
        stage["milestones"] = milestones
    if replace or not stage.get("skills"):
        stage["skills"] = skills


def _apply_free_text_fallback(
    free_text: str,
    stages: List[Dict[str, Any]],
    details: Dict[str, Any],
    profile: ProfileFields,
) -> None:
    ft = free_text.strip()
    if not ft:
        return
    stage = _pick_stage_for_free_text(ft, stages)
    if stage is None:
        return

    summary = ft if len(ft) <= 120 else ft[:117] + "..."
    _append_milestone(
        stage,
        _default_milestone(
            f"Focus: {summary}",
            ft[:300],
            "Added from your refinement request.",
            len(stage.get("milestones") or []) + 1,
        ),
    )

    skill = _extract_skill_keyword(ft)
    if skill:
        _append_skill(stage, skill)
        profile_skills = {_norm_name(s) for s in profile.skills}
        if _norm_name(skill) not in profile_skills:
            _append_skill_gap(details, skill)

    sn = str(stage.get("name") or "")
    snum = int(stage.get("number") or 1)
    tw = list(details.get("thisWeekActions") or [])
    tw.insert(0, {"action": ft[:200], "stageName": sn, "stageNumber": snum})
    details["thisWeekActions"] = tw[:8]


def _apply_enrichment_response(
    stages: List[Dict[str, Any]],
    details: Dict[str, Any],
    raw: Dict[str, Any],
    *,
    stages_needing_content: List[str],
) -> None:
    need_set = {_norm_name(n) for n in stages_needing_content}

    for item in raw.get("newStageContent") or []:
        if not isinstance(item, dict):
            continue
        stage = _stage_by_name(stages, str(item.get("stageName") or ""))
        if stage is None:
            continue
        ms_in = item.get("milestones") or []
        milestones: List[Dict[str, Any]] = []
        if isinstance(ms_in, list):
            for i, m in enumerate(ms_in[:6]):
                if isinstance(m, dict):
                    milestones.append(_normalize_milestone(m, i + 1))
        skills = _normalize_skills(item.get("skills"))
        if milestones or skills:
            replace = _norm_name(str(stage.get("name") or "")) in need_set
            _set_stage_content(
                stage,
                milestones or list(stage.get("milestones") or []),
                skills or list(stage.get("skills") or []),
                replace=replace,
            )

    ft_updates = raw.get("freeTextUpdates")
    if not isinstance(ft_updates, dict):
        return

    for item in ft_updates.get("addMilestones") or []:
        if not isinstance(item, dict):
            continue
        stage = _stage_by_name(stages, str(item.get("stageName") or ""))
        milestone = item.get("milestone")
        if stage is not None and isinstance(milestone, dict):
            _append_milestone(stage, milestone)

    for item in ft_updates.get("addSkills") or []:
        if not isinstance(item, dict):
            continue
        stage = _stage_by_name(stages, str(item.get("stageName") or ""))
        skill_name = str(item.get("skillName") or item.get("name") or "")
        if stage is not None:
            _append_skill(stage, skill_name)

    for item in ft_updates.get("addSkillGaps") or []:
        if not isinstance(item, dict):
            continue
        _append_skill_gap(
            details,
            str(item.get("name") or ""),
            str(item.get("criticality") or "important"),
        )

    tw = ft_updates.get("thisWeekAction")
    if isinstance(tw, dict) and str(tw.get("action") or "").strip():
        actions = list(details.get("thisWeekActions") or [])
        actions.insert(
            0,
            {
                "action": str(tw["action"]).strip()[:200],
                "stageName": str(tw.get("stageName") or "")[:200],
                "stageNumber": int(tw.get("stageNumber") or 1),
            },
        )
        details["thisWeekActions"] = actions[:8]


def _build_enrichment_prompt(
    profile: ProfileFields,
    refinement: Dict[str, Any],
    stages: List[Dict[str, Any]],
    stages_needing_content: List[str],
) -> str:
    lines = [
        "Profile:",
        f"- Current role: {profile.current_role or 'unknown'}",
        f"- Target role: {profile.target_role or 'unknown'}",
        f"- Industry: {profile.industry or 'Technology'}",
        f"- Years experience: {profile.years_experience}",
    ]
    if profile.skills:
        lines.append(f"- Skills: {', '.join(profile.skills[:12])}")
    if profile.career_ambition:
        lines.append(f"- Career ambition: {profile.career_ambition}")

    lines.append("\nCurrent roadmap stages:")
    for st in stages:
        if not isinstance(st, dict):
            continue
        ms = st.get("milestones") or []
        sk = st.get("skills") or []
        m_names = [
            str(m.get("name") or "") for m in ms[:4] if isinstance(m, dict)
        ]
        s_names = [str(s.get("name") or "") for s in sk[:6] if isinstance(s, dict)]
        lines.append(
            f"- Stage {st.get('number')}: {st.get('name')} | "
            f"milestones: {', '.join(m_names) or '(none)'} | "
            f"skills: {', '.join(s_names) or '(none)'}"
        )

    if stages_needing_content:
        lines.append(
            "\nStages needing full milestones and skills content:\n"
            + "\n".join(f"- {n}" for n in stages_needing_content)
        )

    ft = refinement.get("freeTextRequest")
    if isinstance(ft, str) and ft.strip():
        lines.append(f"\nUser free-text refinement request:\n{ft.strip()}")

    pri = refinement.get("skillPriorities")
    if isinstance(pri, list) and pri:
        lines.append("\nSkill priorities (sort skills accordingly in your additions):")
        for p in pri[:12]:
            if isinstance(p, dict):
                lines.append(f"- {p.get('skill')}: {p.get('priority')}")

    return "\n".join(lines)


def _llm_available() -> bool:
    return (get_settings().llm_chat_provider or "mock").lower() != "mock"


async def _enrich_with_llm(
    profile: ProfileFields,
    refinement: Dict[str, Any],
    stages: List[Dict[str, Any]],
    stages_needing_content: List[str],
) -> Optional[Dict[str, Any]]:
    chat = get_chat_provider()
    prompt = _build_enrichment_prompt(
        profile, refinement, stages, stages_needing_content
    )
    messages = [
        {"role": "system", "content": _REFINE_ENRICH_SYSTEM},
        {"role": "user", "content": prompt},
    ]
    text = await chat.complete(messages, temperature=0.35)
    return _extract_json_object(text)


def _apply_fallback_enrichment(
    profile: ProfileFields,
    refinement: Dict[str, Any],
    stages: List[Dict[str, Any]],
    details: Dict[str, Any],
    stages_needing_content: List[str],
) -> None:
    for st in stages:
        if not isinstance(st, dict):
            continue
        name = str(st.get("name") or "")
        if name not in stages_needing_content and not _stage_needs_content(st):
            continue
        if name in stages_needing_content or _stage_needs_content(st):
            ms, sk = _fallback_new_stage_content(
                name,
                int(st.get("number") or 1),
                profile,
            )
            _set_stage_content(st, ms, sk, replace=True)

    ft = refinement.get("freeTextRequest")
    if isinstance(ft, str) and ft.strip():
        _apply_free_text_fallback(ft, stages, details, profile)


async def enrich_refinement_payload(
    profile: ProfileFields,
    refinement: Dict[str, Any],
    payload: Dict[str, Any],
) -> Dict[str, Any]:
    """Populate new-stage content and apply free-text updates to stages/milestones/skills."""
    stages = payload.get("stages") or []
    if not isinstance(stages, list):
        stages = []
    details = payload.get("detailsCache") or {}
    if not isinstance(details, dict):
        details = {}

    stages_needing_content = [
        str(st.get("name") or "")
        for st in stages
        if isinstance(st, dict) and _stage_needs_content(st) and str(st.get("name") or "").strip()
    ]

    ft = refinement.get("freeTextRequest")
    has_free_text = isinstance(ft, str) and bool(ft.strip())
    if not stages_needing_content and not has_free_text:
        return payload

    used_llm = False
    if _llm_available():
        try:
            raw = await _enrich_with_llm(
                profile, refinement, stages, stages_needing_content
            )
            _apply_enrichment_response(
                stages,
                details,
                raw,
                stages_needing_content=stages_needing_content,
            )
            used_llm = True
            emit_json(
                log,
                logging.INFO,
                "bff.refine.enrich",
                source="llm",
                new_stages=len(stages_needing_content),
                has_free_text=has_free_text,
            )
        except (ValueError, json.JSONDecodeError, KeyError) as e:
            emit_json(
                log,
                logging.WARNING,
                "bff.refine.enrich",
                source="llm_failed",
                error=str(e),
            )

    if not used_llm:
        _apply_fallback_enrichment(
            profile, refinement, stages, details, stages_needing_content
        )
        emit_json(
            log,
            logging.INFO,
            "bff.refine.enrich",
            source="fallback",
            new_stages=len(stages_needing_content),
            has_free_text=has_free_text,
        )

    # Ensure any stage still missing content gets fallback rows (e.g. partial LLM response).
    for st in stages:
        if isinstance(st, dict) and _stage_needs_content(st):
            ms, sk = _fallback_new_stage_content(
                str(st.get("name") or ""),
                int(st.get("number") or 1),
                profile,
            )
            _set_stage_content(st, ms, sk, replace=True)

    if has_free_text and not details.get("thisWeekActions"):
        _apply_free_text_fallback(str(ft).strip(), stages, details, profile)

    payload["stages"] = stages
    payload["detailsCache"] = details
    return payload
