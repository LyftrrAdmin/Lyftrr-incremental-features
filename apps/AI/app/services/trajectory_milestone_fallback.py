"""LLM fallback for user milestone payloads when catalog mapping fails."""

from __future__ import annotations

import json
import logging
from typing import Any, Dict, List, Optional

from ..config import get_settings
from ..db import get_pool
from ..derivation import enrich_milestones_payload
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from .bff_trajectory_catalog import (
    ProfileFields,
    milestones_payload_for_catalog_id,
)
from .llm_availability import llm_available as _llm_available
from .trajectory_focus_llm import apply_focus_to_details_cache_async
from .trajectory_generation import _extract_json_object
from .trajectory_retrieval import fetch_trajectories_by_ids

log = logging.getLogger("app.trajectory_milestone_fallback")

_MILESTONE_GEN_SYSTEM = """You generate Lyftrr career roadmap milestones for a user who selected a catalog path.
Prefer Indian tech industry context when relevant.

Return ONLY JSON (no markdown) with this shape:
{
  "stages": [
    {
      "number": 1,
      "name": "stage title max 120 chars",
      "timelineLabel": "e.g. 0-6 months",
      "milestones": [
        {
          "sortOrder": 1,
          "name": "max 200 chars",
          "description": "max 300 chars",
          "rationale": "max 280 chars",
          "recommendedActions": ["action 1", "action 2"],
          "careerValueInr": 400000
        }
      ],
      "skills": [{ "name": "skill name" }]
    }
  ],
  "detailsCache": {
    "skillGaps": [{ "name": "string", "criticality": "important" | "critical" }],
    "yearByYear": [{ "label": "Year 1", "salaryLpa": "22-28", "growthPct": 15 }],
    "skillProgress": [{ "skill": "string", "acquiredPct": 40, "etaLabel": "~3 months" }]
  }
}

Rules:
- Produce 2–4 stages with 2–4 milestones each and 2–4 skills per stage.
- Ground content in the catalog trajectory when provided; personalize skill gaps vs the user's skills.
- Omit thisWeekActions (added server-side)."""


def _catalog_summary(doc: Dict[str, Any]) -> str:
    lines: List[str] = []
    title = (doc.get("title") or "").strip()
    if title:
        lines.append(f"Catalog title: {title}")
    sr = doc.get("start_role")
    tr = doc.get("target_role")
    if isinstance(sr, dict) and sr.get("title"):
        lines.append(f"Start role: {sr['title']}")
    if isinstance(tr, dict) and tr.get("title"):
        lines.append(f"Target role: {tr['title']}")
    subtitle = (doc.get("subtitle") or "").strip()
    if subtitle:
        lines.append(f"Subtitle: {subtitle}")
    et = (doc.get("embedding_text") or "").strip()
    if et:
        lines.append(f"Summary: {et[:800]}")
    stages = doc.get("stages")
    if isinstance(stages, list):
        for st in stages[:4]:
            if isinstance(st, dict):
                lines.append(
                    f"- Stage {st.get('stage_number')}: {st.get('title')} — "
                    f"{st.get('objective', '')}"[:200]
                )
    return "\n".join(lines)


def _build_milestone_prompt(
    profile: ProfileFields,
    catalog_id: str,
    catalog_doc: Optional[Dict[str, Any]],
) -> str:
    lines = [
        "User profile:",
        f"- Current role: {profile.current_role or 'unknown'}",
        f"- Target role: {profile.target_role or 'unknown'}",
        f"- Industry: {profile.industry or 'Technology'}",
        f"- Years experience: {profile.years_experience}",
    ]
    if profile.skills:
        lines.append(f"- Skills: {', '.join(profile.skills[:12])}")
    if profile.career_ambition:
        lines.append(f"- Career ambition: {profile.career_ambition}")
    lines.append(f"\nSelected catalog trajectory id: {catalog_id}")
    if catalog_doc:
        lines.append("\nCatalog context:\n" + _catalog_summary(catalog_doc))
    else:
        lines.append("\nCatalog document was not available — infer a plausible roadmap from the profile.")
    return "\n".join(lines)


def normalize_llm_milestones_payload(raw: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Normalize sparse LLM milestone JSON into stages + detailsCache defaults."""
    stages = raw.get("stages")
    if not isinstance(stages, list) or not stages:
        return None
    details = raw.get("detailsCache")
    if not isinstance(details, dict):
        details = {}
    details.setdefault("skillGaps", [])
    details.setdefault("yearByYear", [])
    details.setdefault("skillProgress", [])
    return {"stages": stages, "detailsCache": details}


def _normalize_llm_payload(raw: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    return normalize_llm_milestones_payload(raw)


async def _load_catalog_document(catalog_id: str) -> Optional[Dict[str, Any]]:
    tid = catalog_id.strip()
    if not tid:
        return None
    pool = await get_pool()
    async with pool.acquire() as conn:
        by_id = await fetch_trajectories_by_ids(conn, [tid])
    item = by_id.get(tid)
    if item is None:
        return None
    return dict(item.document or {})


async def generate_milestones_payload_llm(
    profile: ProfileFields,
    catalog_trajectory_id: str,
    *,
    catalog_doc: Optional[Dict[str, Any]] = None,
) -> Optional[Dict[str, Any]]:
    """LLM-generate initial milestones payload when deterministic mapping fails."""
    if not _llm_available():
        return None
    doc = catalog_doc
    if doc is None:
        try:
            doc = await _load_catalog_document(catalog_trajectory_id)
        except Exception:
            log.exception("milestone_fallback.catalog_load_failed")
            doc = None

    chat = get_chat_provider()
    prompt = _build_milestone_prompt(profile, catalog_trajectory_id, doc)
    messages = [
        {"role": "system", "content": _MILESTONE_GEN_SYSTEM},
        {"role": "user", "content": prompt},
    ]
    text = await chat.complete(messages, temperature=0.35)
    raw = _extract_json_object(text)
    payload = _normalize_llm_payload(raw)
    if payload is None:
        return None
    details = await apply_focus_to_details_cache_async(
        payload.get("stages") or [],
        payload.get("detailsCache") or {},
        profile=profile,
    )
    payload["detailsCache"] = details
    return payload


def _catalog_payload_valid(payload: Optional[Dict[str, Any]]) -> bool:
    if not payload or not isinstance(payload, dict):
        return False
    stages = payload.get("stages")
    return isinstance(stages, list) and len(stages) > 0


async def milestones_payload_with_fallback(
    catalog_trajectory_id: str,
    profile: ProfileFields,
) -> Optional[Dict[str, Any]]:
    """Map catalog to milestones; on failure optionally LLM-generate payload."""
    settings = get_settings()
    tid = catalog_trajectory_id.strip()
    if not tid:
        emit_json(
            log,
            logging.INFO,
            "bff.milestones.fallback",
            source="failed",
            reason="empty_catalog_id",
        )
        return None

    try:
        payload = await milestones_payload_for_catalog_id(tid, profile)
    except ValueError:
        payload = None

    if _catalog_payload_valid(payload):
        emit_json(
            log,
            logging.INFO,
            "bff.milestones.fallback",
            source="catalog",
            catalog_trajectory_id=tid,
        )
        return payload

    if not settings.trajectory_bff_llm_fallback:
        emit_json(
            log,
            logging.INFO,
            "bff.milestones.fallback",
            source="failed",
            reason="catalog_invalid_llm_disabled",
            catalog_trajectory_id=tid,
        )
        return None

    try:
        llm_payload = await generate_milestones_payload_llm(profile, tid)
    except (ValueError, json.JSONDecodeError, KeyError) as exc:
        emit_json(
            log,
            logging.WARNING,
            "bff.milestones.fallback",
            source="failed",
            reason="llm_error",
            error=str(exc),
            catalog_trajectory_id=tid,
        )
        return None

    if _catalog_payload_valid(llm_payload):
        doc = await _load_catalog_document(tid)
        if doc:
            llm_payload = await enrich_milestones_payload(
                llm_payload,
                catalog_trajectory_id=tid,
                catalog_doc=doc,
            )
        else:
            llm_payload = await enrich_milestones_payload(
                llm_payload,
                catalog_trajectory_id=tid,
                catalog_doc={},
            )
        emit_json(
            log,
            logging.INFO,
            "bff.milestones.fallback",
            source="llm",
            catalog_trajectory_id=tid,
            provider=(settings.llm_chat_provider or "mock"),
        )
        return llm_payload

    emit_json(
        log,
        logging.INFO,
        "bff.milestones.fallback",
        source="failed",
        reason="llm_empty_stages",
        catalog_trajectory_id=tid,
    )
    return None
