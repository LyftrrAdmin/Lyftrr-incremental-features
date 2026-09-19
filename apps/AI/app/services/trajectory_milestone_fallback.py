"""LLM fallback for user milestone payloads when catalog mapping fails."""

from __future__ import annotations

import json
import logging
import math
import re
from typing import Any, Dict, List, Optional, Tuple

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

def _milestone_gen_system(detailed_stage_count: int) -> str:
    """System prompt for milestone generation, split by stage depth.

    Stages 1..N are fully detailed exactly as before; stages > N are light:
    empty description/rationale and single-sentence actions only. N is
    runtime config (TRAJECTORY_DETAILED_STAGE_COUNT), so this can't be a
    module constant.
    """
    n = max(0, detailed_stage_count)
    return f"""You generate Lyftrr career roadmap milestones for a user who selected a catalog path.
Prefer Indian tech industry context when relevant.

Return ONLY JSON (no markdown) with this shape:
{{
  "stages": [
    {{
      "number": 1,
      "name": "stage title max 120 chars",
      "timelineLabel": "e.g. 0-6 months",
      "milestones": [
        {{
          "sortOrder": 1,
          "name": "max 200 chars",
          "description": "max 300 chars",
          "rationale": "max 280 chars",
          "recommendedActions": ["action 1", "action 2"],
          "careerValueInr": 400000
        }}
      ],
      "skills": [{{ "name": "skill name" }}]
    }}
  ],
  "detailsCache": {{
    "skillGaps": [{{ "name": "string", "criticality": "important" | "critical" }}],
    "yearByYear": [{{ "label": "Year 1", "salaryLpa": "22-28", "growthPct": 15 }}],
    "skillProgress": [{{ "skill": "string", "acquiredPct": 40, "etaLabel": "~3 months" }}]
  }}
}}

Rules:
- Produce 2–4 stages with 2–4 milestones each and 2–4 skills per stage.
- Stages 1..{n} (detailed): milestones exactly as the shape above — description max 300 chars, rationale max 280 chars, 2–4 recommendedActions.
- Stages above {n} (light): every milestone has "description": "" and "rationale": "" (empty strings), and 3–4 recommendedActions where each action is ONE imperative sentence of at most 120 characters, specific to the target role — no sub-detail, no outcome text.
- careerValueInr is required and must be > 0 for every milestone in every stage.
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


def _llm_stage_weight(stage: Dict[str, Any]) -> float:
    """Same idea as ``bff_trajectory_catalog._stage_weight`` (milestone count
    + skill count, floored at 1), adapted to the LLM-authored stage shape
    (``milestones`` + ``skills`` per ``_MILESTONE_GEN_SYSTEM`` above, vs. the
    catalog's ``milestones`` + ``skills_to_acquire``).
    """
    milestones = stage.get("milestones")
    skills = stage.get("skills")
    count = 0
    if isinstance(milestones, list):
        count += len(milestones)
    if isinstance(skills, list):
        count += len(skills)
    return float(max(1, count))


def _parse_timeline_label(label: Any) -> Optional[Tuple[int, int]]:
    if not isinstance(label, str):
        return None
    m = re.match(r"^\s*(\d+)\s*-\s*(\d+)\s*months?\s*$", label, re.IGNORECASE)
    if m:
        return int(m.group(1)), int(m.group(2))
    m = re.match(r"^\s*(\d+)\s*months?\s*$", label, re.IGNORECASE)
    if m:
        v = int(m.group(1))
        return v, v
    return None


def _dedupe_identical_stage_timelines(stages: List[Dict[str, Any]]) -> None:
    """Mutates ``stages`` in place so no two stages keep an identical
    ``timelineLabel`` purely because the LLM happened to write the same
    string for more than one of them.

    Unlike the deterministic catalog-mapping path (``_stage_timeline`` /
    ``_stage_weight`` in ``bff_trajectory_catalog.py``, which computes each
    stage's timeline from a total + weight), this LLM-authoring path has the
    model invent each stage's ``timelineLabel`` directly with no shared-total
    constraint at all -- confirmed live on "Financial Analyst -> FP&A
    Manager": stages 1 and 2 both came back "8-12 months" while stage 3 came
    back "6-10 months". Only touches the stages when a collision is actually
    present (any label reused by more than one stage), and only when every
    label can be parsed back into a lo/hi month range to reconstruct a total
    to redistribute -- an unparseable/unexpected label format is left alone
    rather than guessed at.
    """
    if not isinstance(stages, list) or len(stages) < 2:
        return
    labels = [s.get("timelineLabel") for s in stages if isinstance(s, dict)]
    if len(labels) != len(stages):
        return  # a non-dict stage snuck in -- leave it to normal validation
    counts: Dict[str, int] = {}
    for label in labels:
        key = str(label)
        counts[key] = counts.get(key, 0) + 1
    if not any(c > 1 for c in counts.values()):
        return

    parsed = [_parse_timeline_label(label) for label in labels]
    if any(p is None for p in parsed):
        return

    total_lo = sum(p[0] for p in parsed)  # type: ignore[index]
    total_hi = sum(p[1] for p in parsed)  # type: ignore[index]
    if total_lo <= 0 and total_hi <= 0:
        return

    weights = [_llm_stage_weight(s) for s in stages]
    total_weight = sum(weights) or float(len(stages))
    for stage, weight in zip(stages, weights):
        share = weight / total_weight
        lo = max(1, int(total_lo * share))
        hi = max(lo, int(total_hi * share))
        stage["timelineLabel"] = f"{lo} months" if lo == hi else f"{lo}-{hi} months"

    # Tie-break pass: two or more stages with equal weight (same
    # milestone+skill count -- common on a trivial stub/LLM roadmap, e.g. a
    # same-current-and-target-role case) get the exact same `share`, so the
    # loop above can still leave them on an identical label. Stagger any
    # group that's still tied by whole months around its shared value.
    label_groups: Dict[str, List[int]] = {}
    for idx, stage in enumerate(stages):
        label_groups.setdefault(str(stage.get("timelineLabel")), []).append(idx)
    for label, idxs in label_groups.items():
        if len(idxs) < 2:
            continue
        parsed = _parse_timeline_label(label)
        if parsed is None:
            continue
        lo0, hi0 = parsed
        n = len(idxs)
        for rank, idx in enumerate(idxs):
            offset = math.floor((rank - (n - 1) / 2) + 0.5)
            lo = max(1, lo0 + offset)
            hi = max(lo, hi0 + offset)
            stages[idx]["timelineLabel"] = (
                f"{lo} months" if lo == hi else f"{lo}-{hi} months"
            )


def normalize_llm_milestones_payload(
    raw: Dict[str, Any],
    detailed_stage_count: Optional[int] = None,
) -> Optional[Dict[str, Any]]:
    """Normalize sparse LLM milestone JSON into stages + detailsCache defaults.

    Also owns the light-shape guarantee for stages past the detail threshold:
    the model is instructed to author them light (see ``_milestone_gen_system``),
    but normalization enforces it even when the model ignores the instruction.
    description/rationale are always coerced to str — the backend calls
    ``.slice()`` on description, so ``None``/absent would crash it.
    """
    stages = raw.get("stages")
    if not isinstance(stages, list) or not stages:
        return None
    n = (
        detailed_stage_count
        if detailed_stage_count is not None
        else get_settings().trajectory_detailed_stage_count
    )
    for idx, stage in enumerate(stages):
        if not isinstance(stage, dict):
            continue
        stage_number = int(stage.get("number") or idx + 1)
        light = stage_number > max(0, n)
        milestones = stage.get("milestones")
        if not isinstance(milestones, list):
            continue
        for milestone in milestones:
            if not isinstance(milestone, dict):
                continue
            if light:
                milestone["description"] = ""
                milestone["rationale"] = ""
                actions = milestone.get("recommendedActions")
                if isinstance(actions, list):
                    milestone["recommendedActions"] = [
                        str(a).strip()[:120] for a in actions if str(a or "").strip()
                    ][:4]
            else:
                milestone["description"] = str(milestone.get("description") or "")
                milestone["rationale"] = str(milestone.get("rationale") or "")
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
        {
            "role": "system",
            "content": _milestone_gen_system(
                get_settings().trajectory_detailed_stage_count
            ),
        },
        {"role": "user", "content": prompt},
    ]
    text = await chat.complete(messages, temperature=0.35)
    raw = _extract_json_object(text)
    payload = _normalize_llm_payload(raw)
    if payload is None:
        return None
    _dedupe_identical_stage_timelines(payload.get("stages") or [])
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
