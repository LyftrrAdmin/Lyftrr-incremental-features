"""Orchestrate milestone skill derivation and activity tagging at ingest."""

from __future__ import annotations

import copy
import hashlib
import json
import logging
from typing import Any

from ..config import get_settings
from ..observability import emit_json
from .activity_tagging import tag_activities_with_skills
from .cache import get_cached_derivation, set_cached_derivation
from .milestone_skills import derive_milestone_skills
from .personalize import personalize_tagged_activities
from .schemas import MilestoneDerivation
from .taxonomy import format_stage_skills

log = logging.getLogger("app.derivation.pipeline")


def milestone_id(stage_number: int, sort_order: int) -> str:
    return f"s{stage_number}-m{sort_order}"


def _source_hash(
    *,
    milestone_name: str,
    milestone_description: str,
    stage_skills: list[dict[str, str]],
    actions: list[str],
) -> str:
    payload = {
        "name": milestone_name.strip(),
        "description": milestone_description.strip(),
        "stageSkills": stage_skills,
        "actions": actions,
    }
    raw = json.dumps(payload, sort_keys=True, ensure_ascii=True)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def _catalog_stage_by_number(
    catalog_doc: dict[str, Any],
    stage_number: int,
) -> dict[str, Any]:
    stages = catalog_doc.get("stages") or []
    if not isinstance(stages, list):
        return {}
    for idx, st in enumerate(stages):
        if not isinstance(st, dict):
            continue
        sn = int(st.get("stage_number") or idx + 1)
        if sn == stage_number:
            return st
    if 1 <= stage_number <= len(stages) and isinstance(stages[stage_number - 1], dict):
        return stages[stage_number - 1]
    return {}


def _payload_stage_context(
    catalog_stage: dict[str, Any],
    payload_stage: dict[str, Any],
) -> dict[str, Any]:
    """Prefer catalog stage skills; fall back to payload stage skill names."""
    if catalog_stage:
        return catalog_stage
    skills_to_acquire: list[dict[str, str]] = []
    from ..services.skills.loader import lookup_skill_key

    for item in payload_stage.get("skills") or []:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or item.get("skill") or "").strip()
        if not name:
            continue
        key = lookup_skill_key(name)
        row: dict[str, str] = {"skill_name": name}
        if key:
            row["skill_key"] = key
        skills_to_acquire.append(row)
    return {
        "title": payload_stage.get("name") or "",
        "skills_to_acquire": skills_to_acquire,
    }


def _apply_derivation_to_milestone(
    milestone: dict[str, Any],
    derivation: MilestoneDerivation,
) -> None:
    milestone["skillsToDevelop"] = [
        item.model_dump(by_alias=True) for item in derivation.skills_to_develop
    ]
    milestone["derivationStatus"] = derivation.derivation_status
    milestone["milestoneId"] = derivation.milestone_id
    tagged = [item.model_dump(by_alias=True) for item in derivation.tagged_activities]
    milestone["taggedActivities"] = tagged
    milestone["recommendedActions"] = [
        str(item.get("action") or "") for item in tagged if str(item.get("action") or "").strip()
    ] or milestone.get("recommendedActions") or []


async def derive_milestone_derivation(
    *,
    trajectory_id: str,
    stage_number: int,
    sort_order: int,
    milestone_name: str,
    milestone_description: str,
    actions: list[str],
    catalog_stage: dict[str, Any],
) -> MilestoneDerivation:
    """Derive or load cached skills + activity tags for one milestone."""
    settings = get_settings()
    mid = milestone_id(stage_number, sort_order)
    stage_skills = format_stage_skills(catalog_stage)
    source_hash = _source_hash(
        milestone_name=milestone_name,
        milestone_description=milestone_description,
        stage_skills=stage_skills,
        actions=actions,
    )
    tv = settings.derivation_taxonomy_version

    if settings.trajectory_derivation_enabled:
        cached = await get_cached_derivation(
            trajectory_id,
            mid,
            taxonomy_version=tv,
            source_hash=source_hash,
        )
        if cached is not None:
            cached.derivation_status = "cached"
            emit_json(
                log,
                logging.INFO,
                "derivation.cache.hit",
                trajectory_id=trajectory_id,
                milestone_id=mid,
            )
            return cached

    skills, skills_ok = await derive_milestone_skills(
        milestone_name=milestone_name,
        milestone_description=milestone_description,
        stage=catalog_stage,
    )
    tagged, tags_ok = await tag_activities_with_skills(actions, skills)
    status = "derived" if skills_ok and tags_ok else "pending_derivation"
    if status == "pending_derivation":
        emit_json(
            log,
            logging.WARNING,
            "derivation.editorial_queue",
            trajectory_id=trajectory_id,
            milestone_id=mid,
            milestone_name=milestone_name[:120],
            skills_ok=skills_ok,
            tags_ok=tags_ok,
        )

    derivation = MilestoneDerivation(
        milestone_id=mid,
        source_hash=source_hash,
        skills_to_develop=skills,
        tagged_activities=tagged,
        derivation_status=status,
    )

    if settings.trajectory_derivation_enabled and skills:
        await set_cached_derivation(
            derivation,
            trajectory_id,
            taxonomy_version=tv,
        )

    return derivation


async def enrich_milestones_payload(
    payload: dict[str, Any],
    *,
    catalog_trajectory_id: str,
    catalog_doc: dict[str, Any],
    skill_proficiency: dict[str, int] | None = None,
    gap_skill_keys: list[str] | None = None,
) -> dict[str, Any]:
    """Attach derived skills and tagged activities to each milestone in a payload.

    When ``skill_proficiency`` / ``gap_skill_keys`` are provided, tagged activities
    are gated and ordered against the readiness gap (cleared skills deprioritized).
    """
    settings = get_settings()
    if not settings.trajectory_derivation_enabled:
        return payload

    out = copy.deepcopy(payload)
    stages = out.get("stages")
    if not isinstance(stages, list):
        return out

    details = out.get("detailsCache") if isinstance(out.get("detailsCache"), dict) else {}
    gaps = gap_skill_keys
    if gaps is None and isinstance(details, dict):
        raw_gaps = details.get("coreGapSkillKeys") or []
        if isinstance(raw_gaps, list):
            gaps = [str(k) for k in raw_gaps if k]

    tid = catalog_trajectory_id.strip()
    for stage in stages:
        if not isinstance(stage, dict):
            continue
        stage_number = int(stage.get("number") or 1)
        catalog_stage = _catalog_stage_by_number(catalog_doc, stage_number)
        stage_context = _payload_stage_context(catalog_stage, stage)
        milestones = stage.get("milestones") or []
        if not isinstance(milestones, list):
            continue
        for milestone in milestones:
            if not isinstance(milestone, dict):
                continue
            sort_order = int(milestone.get("sortOrder") or 1)
            name = str(milestone.get("name") or "").strip()
            description = str(milestone.get("description") or name).strip()
            actions_raw = milestone.get("recommendedActions") or milestone.get(
                "recommended_actions"
            )
            actions = (
                [str(a).strip() for a in actions_raw if str(a).strip()]
                if isinstance(actions_raw, list)
                else []
            )
            derivation = await derive_milestone_derivation(
                trajectory_id=tid,
                stage_number=stage_number,
                sort_order=sort_order,
                milestone_name=name,
                milestone_description=description,
                actions=actions,
                catalog_stage=stage_context,
            )
            _apply_derivation_to_milestone(milestone, derivation)
            personalize_tagged_activities(
                milestone,
                skill_proficiency=skill_proficiency,
                gap_skill_keys=gaps,
            )

    emit_json(
        log,
        logging.INFO,
        "derivation.payload.enriched",
        trajectory_id=tid,
        stage_count=len(stages),
        personalized=bool(skill_proficiency or gaps),
    )
    return out
