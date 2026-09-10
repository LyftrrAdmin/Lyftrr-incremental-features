"""Catalog-grounded trajectory summary projection for pre-select UI.

The ``project_*`` functions are a deterministic mapping from
``career_trajectories.document`` — no LLM, no I/O, pure and synchronously
testable (see ``tests/test_trajectory_summary.py``); do not add LLM/DB calls
inside them. ``build_trajectory_summary`` (the ``POST
/internal/trajectory/summary`` entrypoint) is the one async layer allowed to
enrich that deterministic projection — today it optionally regrounds
``thingsToKnow.aiImpact`` with a skill-demand-aware LLM call
(``trajectory_ai_impact_llm.py``), always falling back to the deterministic
projection below on any failure.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Mapping, Optional, Tuple

from ..db import get_pool
from ..observability import emit_json
from .aspiration_realism import format_months_as_timeline_label
from .bff_trajectory_catalog import ProfileFields, _display_role_title
from .skill_demand import fetch_skill_demand
from .skills.loader import lookup_skill_key
from .trajectory_ai_impact_llm import compute_ai_impact_llm_first
from .trajectory_retrieval import fetch_trajectories_by_ids

log = logging.getLogger("app.trajectory_summary")

MAX_SKILLS = 20
MAX_THINGS_BULLETS = 6
FOOTER_NOTE = "Consistent small steps compound into big outcomes."
OUTLOOK_CAPTION = "Based on your current experience, location and market trends"


class CatalogNotFoundError(LookupError):
    """Raised when ``catalogTrajectoryId`` is unknown."""


def _as_dict(value: Any) -> Dict[str, Any]:
    return dict(value) if isinstance(value, Mapping) else {}


def _as_list(value: Any) -> List[Any]:
    return list(value) if isinstance(value, list) else []


def _safe_int(value: Any) -> Optional[int]:
    try:
        if value is None:
            return None
        return int(value)
    except (TypeError, ValueError):
        return None


def _doc_duration_months(doc: Dict[str, Any]) -> Tuple[Optional[int], Optional[int]]:
    return _safe_int(doc.get("total_duration_months_min")), _safe_int(
        doc.get("total_duration_months_max")
    )


def _duration_months_from_stage(stage: Dict[str, Any]) -> Tuple[Optional[int], Optional[int]]:
    dur = stage.get("duration_months")
    if isinstance(dur, Mapping):
        return _safe_int(dur.get("min")), _safe_int(dur.get("max"))
    if isinstance(dur, (int, float)):
        n = int(dur)
        return n, n
    return None, None


def _inr_to_lpa_label(salary_block: Any, *, median_only: bool = False) -> Optional[str]:
    block = _as_dict(salary_block)
    if not block:
        return None
    tier = _as_dict(block.get("tier_2") or block.get("tier_1"))
    if not tier:
        return None
    med = _safe_int(tier.get("median"))
    lo = _safe_int(tier.get("min"))
    hi = _safe_int(tier.get("max"))
    if median_only and med is not None:
        return f"{max(1, med // 100_000)} LPA"
    if lo is not None and hi is not None:
        return f"{max(1, lo // 100_000)}–{max(1, hi // 100_000)} LPA"
    if med is not None:
        return f"{max(1, med // 100_000)} LPA"
    return None


def _months_label(lo: Optional[int], hi: Optional[int], *, prefer_months: bool = False) -> str:
    if lo is None and hi is None:
        return "—"
    a = lo if lo is not None else hi
    b = hi if hi is not None else lo
    assert a is not None and b is not None
    if prefer_months or (a < 12 and b < 12):
        if a == b:
            return f"{a} months"
        return f"{a}-{b} months"
    # Prefer month framing when both values are month counts under 60 and
    # the UI mock shows months (Commitment / stage timelines).
    if a >= 12 or b >= 12:
        if a == b:
            return f"{a} months"
        return f"{a}-{b} months"
    return format_months_as_timeline_label(a, b)


def _track_label(transition_type: str) -> str:
    tt = (transition_type or "").strip().lower()
    if tt in ("vertical_growth", "ic_to_management"):
        return "Same Track" if tt == "vertical_growth" else "Track Switch"
    if tt in ("horizontal_pivot", "company_type_switch"):
        return "Domain Switch"
    return "Career Path"


def _provenance(doc: Dict[str, Any]) -> str:
    status = str(doc.get("status") or doc.get("provenance") or "").strip().lower()
    if status in ("curated", "reviewed", "ai_generated", "draft"):
        return status if status != "ai_generated" else "ai_generated"
    sources = _as_list(doc.get("source_attribution"))
    joined = " ".join(str(s) for s in sources).lower()
    if "expert review" in joined or "curated" in joined:
        return "curated"
    if "ai-generated" in joined or "ai generated" in joined:
        return "ai_generated"
    return "curated"


def _milestone_count(stage: Dict[str, Any]) -> int:
    milestones = _as_list(stage.get("milestones"))
    return len(milestones)


def _collect_skill_hours(doc: Dict[str, Any]) -> Tuple[int, int, bool]:
    """Return (total_hours, paid_hours, has_paid_flag)."""
    total = 0
    paid = 0
    saw_paid_flag = False
    for stage in _as_list(doc.get("stages")):
        st = _as_dict(stage)
        for item in _as_list(st.get("skills_to_acquire")):
            row = _as_dict(item)
            hours = _safe_int(row.get("time_investment_hours")) or 0
            total += max(0, hours)
            flag = str(row.get("free_or_paid") or "").strip().lower()
            if flag:
                saw_paid_flag = True
            if flag == "paid":
                paid += max(0, hours)
    return total, paid, saw_paid_flag


def _learning_investment_band(total_hours: int, paid_hours: int, saw_paid: bool) -> Tuple[str, str]:
    """Return (label, source)."""
    basis = paid_hours if saw_paid and paid_hours > 0 else total_hours
    source = "catalog" if saw_paid and paid_hours > 0 else "heuristic"
    if basis <= 0:
        return "2-5K", "heuristic"
    if basis < 40:
        return "2-5K", source
    if basis <= 120:
        return "5-10K", source
    return "10-20K", source


def _weekly_effort_band(total_hours: int, months_mid: Optional[float]) -> Tuple[str, str]:
    if total_hours <= 0 or not months_mid or months_mid <= 0:
        return "6-8 hrs a week", "heuristic"
    weeks = months_mid * 4.3
    hrs = total_hours / weeks
    if hrs < 5:
        return "4-6 hrs a week", "heuristic"
    if hrs < 7.5:
        return "6-8 hrs a week", "heuristic"
    if hrs < 10:
        return "8-12 hrs a week", "heuristic"
    return "10-15 hrs a week", "heuristic"


def project_header(doc: Dict[str, Any]) -> Dict[str, Any]:
    stages = [s for s in _as_list(doc.get("stages")) if isinstance(s, Mapping)]
    lo, hi = _doc_duration_months(doc)
    transition = str(doc.get("transition_type") or "")
    return {
        "title": str(doc.get("title") or "").strip() or "Career trajectory",
        "subtitle": str(doc.get("subtitle") or "").strip(),
        "transitionType": transition,
        "trackLabel": _track_label(transition),
        "stageCount": len(stages),
        "typicalTimelineLabel": _months_label(lo, hi, prefer_months=True),
        "difficulty": str(doc.get("difficulty") or "").strip(),
        "provenance": _provenance(doc),
    }


def project_outlook(
    doc: Dict[str, Any],
    profile: ProfileFields | None = None,
) -> Dict[str, Any]:
    start = _as_dict(doc.get("start_role"))
    role_title = str(start.get("title") or "").strip()
    if profile and (profile.current_role or "").strip():
        role_title = profile.current_role.strip()
    if not role_title:
        role_title = "Current role"

    nodes: List[Dict[str, Any]] = [
        {
            "kind": "current",
            "label": "Current Role",
            "roleTitle": role_title,
            "timelineLabel": None,
            "milestoneCount": None,
            "salaryLpaLabel": _inr_to_lpa_label(
                start.get("salary_range_inr"),
                median_only=True,
            ),
        }
    ]

    for stage in _as_list(doc.get("stages")):
        st = _as_dict(stage)
        if not st:
            continue
        num = _safe_int(st.get("stage_number")) or (len(nodes))
        title = str(st.get("title") or f"Stage {num}").strip()
        short = title.split(" and ")[0].strip() if title else f"Stage {num}"
        if len(short) > 40:
            short = short[:37] + "…"
        lo, hi = _duration_months_from_stage(st)
        nodes.append(
            {
                "kind": "stage",
                "label": f"Stage {num} | {short}",
                "roleTitle": _display_role_title(st.get("role_during_stage"), title),
                "timelineLabel": _months_label(lo, hi, prefer_months=True)
                if lo or hi
                else None,
                "milestoneCount": _milestone_count(st) or None,
                "salaryLpaLabel": _inr_to_lpa_label(st.get("salary_at_stage_end_inr")),
            }
        )

    return {"caption": OUTLOOK_CAPTION, "nodes": nodes}


def project_commitment(doc: Dict[str, Any]) -> Dict[str, Any]:
    lo, hi = _doc_duration_months(doc)
    # Unlike _months_label(..., prefer_months=True) (used for typicalTimelineLabel/
    # per-stage timelineLabel, unaffected by this), this label goes through
    # format_months_as_timeline_label() directly so large estimates read as years
    # ("12-20 years") instead of raw months ("150 months"), consistent with how
    # path.timelineLabel is already shown on /trajectory-detail and /rise.
    if lo is None and hi is None:
        timeline = "—"
    else:
        timeline = format_months_as_timeline_label(
            lo if lo is not None else hi,
            hi if hi is not None else lo,
        )
    total_h, paid_h, saw_paid = _collect_skill_hours(doc)
    invest_label, invest_src = _learning_investment_band(total_h, paid_h, saw_paid)
    mid: Optional[float] = None
    if lo is not None and hi is not None:
        mid = (lo + hi) / 2.0
    elif lo is not None:
        mid = float(lo)
    elif hi is not None:
        mid = float(hi)
    weekly_label, weekly_src = _weekly_effort_band(total_h, mid)

    success = _as_dict(doc.get("success_factors"))
    deviation = str(success.get("typical_timeline_deviation") or "").strip()
    if deviation:
        success_label = "Most take longer than estimate"
        success_caption = (
            "Grounded from catalog timeline deviation — not a measured cohort %"
        )
    else:
        success_label = "within typical timeline"
        success_caption = (
            "Grounded from catalog timeline ranges — not a measured cohort %"
        )

    return {
        "learningInvestmentLabel": invest_label,
        "learningInvestmentCaption": "Courses, certifications, resources",
        "learningInvestmentSource": invest_src,
        "averageTimelineLabel": timeline,
        "averageTimelineCaption": "to reach target role",
        "weeklyEffortLabel": weekly_label,
        "weeklyEffortCaption": "focused & consistent time",
        "weeklyEffortSource": weekly_src,
        "successRateLabel": success_label,
        "successRateCaption": success_caption,
        "footerNote": FOOTER_NOTE,
    }


def _resolve_skill_key(row: Dict[str, Any], name: str) -> str:
    """Canonical skill key for demand lookups: explicit ``skill_key`` first,
    else resolve free-text ``name`` through the shared skills taxonomy
    (same resolver ``trajectory_generation.py`` uses for LLM-authored
    catalog entries). Never guesses — an unresolved skill just has no
    demand signal, per ``skill_demand.py``'s contract."""
    explicit = str(row.get("skill_key") or "").strip()
    if explicit:
        return explicit
    return lookup_skill_key(name) or ""


def _collect_skill_rows(doc: Dict[str, Any]) -> List[Dict[str, str]]:
    """Same skills/order/dedup/cap as ``project_skills``, plus ``skill_key``
    for callers (today: the AI Impact enrichment) that need to join against
    real demand data. ``project_skills`` stays byte-for-byte the same public
    shape it always was."""
    out: List[Dict[str, str]] = []
    seen: set[str] = set()
    for stage in _as_list(doc.get("stages")):
        st = _as_dict(stage)
        for item in _as_list(st.get("skills_to_acquire")):
            row = _as_dict(item)
            name = str(
                row.get("skill_name") or row.get("skill") or row.get("skill_key") or ""
            ).strip()
            if not name:
                continue
            key = name.lower()
            if key in seen:
                continue
            seen.add(key)
            out.append(
                {
                    "name": name,
                    "category": str(row.get("skill_category") or "").strip(),
                    "skill_key": _resolve_skill_key(row, name),
                }
            )
            if len(out) >= MAX_SKILLS:
                return out

    if out:
        return out

    target = _as_dict(doc.get("target_role"))
    for item in _as_list(target.get("key_skills")):
        row = _as_dict(item)
        name = str(row.get("skill") or row.get("skill_name") or "").strip()
        if not name:
            continue
        key = name.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append({"name": name, "category": "", "skill_key": _resolve_skill_key(row, name)})
        if len(out) >= MAX_SKILLS:
            break
    return out


def project_skills(doc: Dict[str, Any]) -> List[Dict[str, str]]:
    return [
        {"name": row["name"], "category": row["category"]}
        for row in _collect_skill_rows(doc)
    ]


def project_things_to_know(doc: Dict[str, Any]) -> Dict[str, Any]:
    bullets: List[str] = []
    for item in _as_list(doc.get("not_right_for")):
        text = str(item or "").strip()
        if text:
            bullets.append(text)
        if len(bullets) >= MAX_THINGS_BULLETS:
            break

    success = _as_dict(doc.get("success_factors"))
    deviation = str(success.get("typical_timeline_deviation") or "").strip()
    if deviation and len(bullets) < MAX_THINGS_BULLETS:
        # Keep a short first sentence for the card.
        short = deviation.split(". ")[0].strip()
        if short and not short.endswith("."):
            short += "."
        if short:
            bullets.append(short)

    if len(bullets) < 2:
        for stage in _as_list(doc.get("stages")):
            st = _as_dict(stage)
            obj = str(st.get("objective") or "").strip()
            if obj:
                bullets.append(obj.split(". ")[0].strip().rstrip(".") + ".")
            if len(bullets) >= min(4, MAX_THINGS_BULLETS):
                break

    fp = _as_dict(doc.get("future_proofing"))
    ai = _as_dict(fp.get("ai_impact_on_trajectory"))
    target = _as_dict(doc.get("target_role"))
    growth = _as_dict(target.get("growth_outlook"))
    level = str(
        ai.get("impact_level")
        or growth.get("ai_automation_risk")
        or "medium"
    ).strip().lower()
    detail = str(ai.get("description") or ai.get("adaptation_needed") or "").strip()
    summary = _ai_impact_summary(level, detail, doc)

    return {
        "bullets": bullets[:MAX_THINGS_BULLETS],
        "aiImpact": {
            "level": level or "medium",
            "summary": summary,
            "detail": detail,
        },
    }


def _target_role_label(doc: Dict[str, Any]) -> str:
    target = _as_dict(doc.get("target_role"))
    title = str(target.get("title") or "").strip()
    if title:
        return title
    doc_title = str(doc.get("title") or "").strip()
    lower = doc_title.lower()
    if " to " in lower:
        idx = lower.rfind(" to ")
        return doc_title[idx + 4 :].strip()
    return ""


def _ai_impact_summary(level: str, detail: str, doc: Dict[str, Any] | None = None) -> str:
    cleaned = " ".join(detail.split())
    if cleaned:
        first = cleaned.split(". ")[0].strip()
        if first and not first.endswith("."):
            first += "."
        return first[:220]

    doc = doc or {}
    role = _target_role_label(doc)
    domain = _path_domain_phrase(doc)

    if level in ("low", "very_low"):
        if role:
            msg = (
                f"{role} roles are relatively AI-resilient; human judgment, "
                "coaching, and domain expertise remain central."
            )
        else:
            msg = (
                f"This {domain} path is relatively AI-resilient; human judgment "
                "and domain expertise remain central."
            )
    elif level in ("high", "critical", "very_high"):
        if role:
            msg = (
                f"AI may automate parts of {role} work — plan early for "
                "responsibilities that need human accountability."
            )
        else:
            msg = (
                f"AI disruption risk is elevated for this {domain} path — "
                "plan adaptations early."
            )
    elif role:
        msg = (
            f"AI will change how {role} roles operate; judgment, stakeholder "
            "trust, and domain expertise still matter."
        )
    else:
        msg = (
            f"AI will reshape parts of this {domain} path; human judgment and "
            "domain expertise remain in demand."
        )
    return msg[:220]


def _path_domain_phrase(doc: Dict[str, Any]) -> str:
    target = _as_dict(doc.get("target_role"))
    blob = " ".join(
        [
            str(doc.get("title") or ""),
            str(doc.get("industry") or ""),
            str(doc.get("function") or ""),
            str(target.get("title") or ""),
        ]
    ).lower()
    if any(k in blob for k in ("fashion", "apparel", "textile", "couture")):
        return "fashion"
    if any(k in blob for k in ("financ", "cfo", "account", "audit")):
        return "finance"
    if any(k in blob for k in ("nurse", "surgeon", "clinical", "hospital")):
        return "healthcare"
    if any(k in blob for k in ("product manager", "product management")):
        return "product"
    if any(k in blob for k in ("design", "ux", "ui")):
        return "design"
    if any(k in blob for k in ("engineer", "software", "sde", "developer")):
        return "engineering"
    return "career"


def project_decision_points(doc: Dict[str, Any]) -> List[Dict[str, Any]]:
    branching = _as_dict(doc.get("branching"))
    out: List[Dict[str, Any]] = []
    for item in _as_list(branching.get("decision_points")):
        row = _as_dict(item)
        after = _safe_int(row.get("after_stage"))
        if after is None or after < 1:
            continue
        factors = str(row.get("decision_factors") or "").strip()
        options = _as_list(row.get("options"))
        if not factors and options:
            paths = [
                str(_as_dict(o).get("path") or "").strip()
                for o in options
                if _as_dict(o).get("path")
            ]
            factors = " or ".join(paths[:2]) if paths else ""
        out.append(
            {
                "afterStage": after,
                "badge": "Coming Later",
                "summary": factors,
            }
        )
    return out


def project_trajectory_summary_from_doc(
    catalog_trajectory_id: str,
    doc: Dict[str, Any],
    profile: ProfileFields | None = None,
) -> Dict[str, Any]:
    return {
        "catalogTrajectoryId": catalog_trajectory_id,
        "header": project_header(doc),
        "careerOutlook": project_outlook(doc, profile),
        "commitment": project_commitment(doc),
        "skillsYouWillBuild": project_skills(doc),
        "thingsToKnow": project_things_to_know(doc),
        "decisionPoints": project_decision_points(doc),
    }


async def load_catalog_document(catalog_trajectory_id: str) -> Dict[str, Any]:
    tid = (catalog_trajectory_id or "").strip()
    if not tid:
        raise CatalogNotFoundError("empty catalogTrajectoryId")
    pool = await get_pool()
    async with pool.acquire() as conn:
        by_id = await fetch_trajectories_by_ids(conn, [tid])
    item = by_id.get(tid)
    if item is None:
        raise CatalogNotFoundError(tid)
    return dict(item.document or {})


async def _enrich_ai_impact_with_llm(doc: Dict[str, Any], payload: Dict[str, Any]) -> Dict[str, Any]:
    """Regrounds ``thingsToKnow.aiImpact`` with a skill-demand-aware LLM call.

    Always returns a valid ``thingsToKnow`` dict — on any failure (no
    skills, LLM unconfigured, demand lookup error, malformed LLM output,
    provider outage) this returns the deterministic ``payload["thingsToKnow"]``
    unchanged, per this endpoint's documented graceful-degrade contract.
    """
    things_to_know = payload["thingsToKnow"]
    skill_rows = _collect_skill_rows(doc)
    skill_keys = [row["skill_key"] for row in skill_rows if row.get("skill_key")]

    try:
        demand_counts = await fetch_skill_demand(skill_keys) if skill_keys else {}
    except Exception as exc:
        emit_json(
            log,
            logging.WARNING,
            "bff.trajectory_summary.ai_impact",
            source="deterministic_fallback",
            reason="demand_fetch_error",
            error=str(exc),
        )
        return things_to_know

    target_role = _target_role_label(doc) or _path_domain_phrase(doc)
    ai_impact, _source = await compute_ai_impact_llm_first(
        target_role=target_role,
        skills=skill_rows,
        demand_counts=demand_counts,
        fallback=things_to_know["aiImpact"],
    )
    return {**things_to_know, "aiImpact": ai_impact}


async def build_trajectory_summary(
    catalog_trajectory_id: str,
    profile: ProfileFields | None = None,
) -> Dict[str, Any]:
    doc = await load_catalog_document(catalog_trajectory_id)
    payload = project_trajectory_summary_from_doc(
        catalog_trajectory_id.strip(),
        doc,
        profile,
    )
    payload["thingsToKnow"] = await _enrich_ai_impact_with_llm(doc, payload)
    emit_json(
        log,
        logging.INFO,
        "bff.trajectory_summary.built",
        catalog_trajectory_id=catalog_trajectory_id.strip(),
        stage_count=payload["header"]["stageCount"],
        skill_count=len(payload["skillsYouWillBuild"]),
        decision_point_count=len(payload["decisionPoints"]),
    )
    return payload
