"""Orchestrate milestone skill derivation and activity tagging at ingest."""

from __future__ import annotations

import copy
import hashlib
import json
import logging
from typing import Any

from ..config import get_settings
from ..observability import emit_json
from .action_authoring import action_source_text, author_action_rows
from .activity_tagging import tag_activities_with_skills
from .cache import (
    get_cached_action_rows,
    get_cached_derivation,
    set_cached_action_rows,
    set_cached_derivation,
)
from .light_mode import build_light_derivation, is_light_stage
from .milestone_skills import derive_milestone_skills
from .personalize import personalize_tagged_activities
from .prompts import ACTION_AUTHORING_VERSION
from .schemas import MilestoneDerivation, TaggedActivity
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
    mode: str,
) -> str:
    # `mode` ("light" | "detailed") scopes cache keys per depth, so flipping
    # TRAJECTORY_DETAILED_STAGE_COUNT can never serve a cached entry of the
    # other depth. Pre-change entries hash differently and simply go cold.
    payload = {
        "name": milestone_name.strip(),
        "description": milestone_description.strip(),
        "stageSkills": stage_skills,
        "actions": actions,
        "mode": mode,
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
    # R13: an authored description replaces the projected one. Never the other
    # way round, and never an empty overwrite - the catalog's own description
    # (or no description at all) is the fallback.
    if derivation.authored_description.strip():
        milestone["description"] = derivation.authored_description.strip()
    # model_dump carries `details` and `gain` through with the rest of the
    # row, so the backend job processor sees them without a second shape.
    tagged = [item.model_dump(by_alias=True) for item in derivation.tagged_activities]
    milestone["taggedActivities"] = tagged
    milestone["recommendedActions"] = [
        str(item.get("action") or "") for item in tagged if str(item.get("action") or "").strip()
    ] or milestone.get("recommendedActions") or []


async def _authored_rows(
    *,
    settings: Any,
    catalog_stage: dict[str, Any],
    catalog_milestone: dict[str, Any] | None,
    skills: list[Any],
    sort_order: int,
) -> tuple[list[TaggedActivity], str]:
    """Author action rows when the flag is on, using a content-keyed cache.

    Returns an empty list when authoring is off, when there is no catalog
    milestone to author from, or when it produced nothing - and the caller
    then keeps today's behaviour of tagging the projected rows.
    """
    if not getattr(settings, "trajectory_action_authoring_enabled", False):
        return [], ""
    if not catalog_milestone or not skills:
        return [], ""

    # Keyed on catalog content only, so two Risers on the same path share one
    # LLM call. Legitimate only because no Riser data enters the prompt.
    source_hash = hashlib.sha256(
        action_source_text(catalog_stage, catalog_milestone).encode("utf-8")
    ).hexdigest()[:16]
    cached = await get_cached_action_rows(
        source_hash,
        prompt_version=ACTION_AUTHORING_VERSION,
    )
    if isinstance(cached, dict):
        try:
            rows = [TaggedActivity.model_validate(r) for r in cached.get("rows") or []]
            if rows:
                emit_json(
                    log,
                    logging.INFO,
                    "derivation.action_cache.hit",
                    row_count=len(rows),
                )
                return rows, str(cached.get("description") or "")
        except Exception as exc:  # a stale shape is a miss, never a failure
            log.warning("derivation.action_cache.stale err=%s", exc)

    result = await author_action_rows(
        catalog_milestone,
        catalog_stage,
        skills,
        index=max(0, sort_order - 1),
    )
    if not result.rows:
        return [], ""
    if result.all_confident:
        await set_cached_action_rows(
            source_hash,
            {
                "rows": [r.model_dump(by_alias=True) for r in result.rows],
                "description": result.description,
            },
            prompt_version=ACTION_AUTHORING_VERSION,
        )
    return result.rows, result.description


async def derive_milestone_derivation(
    *,
    trajectory_id: str,
    stage_number: int,
    sort_order: int,
    milestone_name: str,
    milestone_description: str,
    actions: list[str],
    catalog_stage: dict[str, Any],
    catalog_milestone: dict[str, Any] | None = None,
) -> MilestoneDerivation:
    """Derive or load cached skills + activity tags for one milestone."""
    settings = get_settings()
    light = is_light_stage(stage_number, settings.trajectory_detailed_stage_count)
    mid = milestone_id(stage_number, sort_order)
    stage_skills = format_stage_skills(catalog_stage)
    source_hash = _source_hash(
        milestone_name=milestone_name,
        milestone_description=milestone_description,
        stage_skills=stage_skills,
        actions=actions,
        mode="light" if light else "detailed",
    )
    tv = settings.derivation_taxonomy_version

    # Light stages are deterministic and sub-ms: no LLM steps, and no cache
    # read/write either — skipping the read makes a stale detailed entry
    # served to a light stage structurally impossible.
    if light:
        return build_light_derivation(
            stage_number=stage_number,
            sort_order=sort_order,
            actions=actions,
            catalog_stage=catalog_stage,
            source_hash=source_hash,
        )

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

    # Authoring runs BEFORE tagging, because tagging can only label rows that
    # already exist. This is where the cap of two disappeared at its source:
    # the catalog projection no longer decides how many activities a milestone
    # has (decision D4).
    authored, authored_description = await _authored_rows(
        settings=settings,
        catalog_stage=catalog_stage,
        catalog_milestone=catalog_milestone,
        skills=skills,
        sort_order=sort_order,
    )
    if authored:
        tagged, tags_ok = authored, all(not r.needs_review for r in authored)
    else:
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
        authored_description=authored_description,
    )

    if settings.trajectory_derivation_enabled and skills:
        await set_cached_derivation(
            derivation,
            trajectory_id,
            taxonomy_version=tv,
        )

    return derivation


def has_authored_rows(milestone: dict[str, Any]) -> bool:
    """True when a milestone already carries rows someone authored for it.

    "Authored" means at least one row with a detail line or an outcome. The
    light path produces neither, and a catalog-mapped milestone arrives with no
    rows at all, so this is only ever true for content the refine pass wrote --
    a stage the Riser added through Edit Roadmap, or a milestone they added to
    an existing stage.
    """
    rows = milestone.get("taggedActivities") or milestone.get("tagged_activities")
    if not isinstance(rows, list) or not rows:
        return False
    return any(
        isinstance(row, dict) and (row.get("details") or row.get("gain"))
        for row in rows
    )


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
        light = is_light_stage(stage_number, settings.trajectory_detailed_stage_count)
        catalog_stage = _catalog_stage_by_number(catalog_doc, stage_number)
        stage_context = _payload_stage_context(catalog_stage, stage)
        milestones = stage.get("milestones") or []
        if not isinstance(milestones, list):
            continue
        preserved = 0
        for milestone in milestones:
            if not isinstance(milestone, dict):
                continue

            # Edit Roadmap already authored this one, with detail lines and an
            # outcome. Re-deriving would replace it, and past the detail
            # threshold the light path below would strip both -- which is
            # exactly why a stage the Riser added at position 3 rendered flat
            # while stages 1 and 2 rendered correctly. The light/detailed split
            # still governs every milestone the Riser did not just author, so a
            # questionnaire roadmap is unaffected and a light stage that gains
            # one new milestone keeps the rest of its rows light.
            if has_authored_rows(milestone):
                preserved += 1
                personalize_tagged_activities(
                    milestone,
                    skill_proficiency=skill_proficiency,
                    gap_skill_keys=gaps,
                )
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
            catalog_milestones = catalog_stage.get("milestones") or []
            catalog_milestone = (
                catalog_milestones[sort_order - 1]
                if isinstance(catalog_milestones, list)
                and 1 <= sort_order <= len(catalog_milestones)
                and isinstance(catalog_milestones[sort_order - 1], dict)
                else None
            )
            derivation = await derive_milestone_derivation(
                trajectory_id=tid,
                stage_number=stage_number,
                sort_order=sort_order,
                milestone_name=name,
                milestone_description=description,
                actions=actions,
                catalog_stage=stage_context,
                catalog_milestone=catalog_milestone,
            )
            _apply_derivation_to_milestone(milestone, derivation)
            if light:
                # F2: empty *strings*, never omitted — the backend calls
                # .slice() on description. Done here, after the apply, so the
                # R13 no-empty-overwrite guard stays intact for detailed stages.
                milestone["description"] = ""
                milestone["rationale"] = ""
            personalize_tagged_activities(
                milestone,
                skill_proficiency=skill_proficiency,
                gap_skill_keys=gaps,
            )
        if preserved:
            emit_json(
                log,
                logging.INFO,
                "derivation.authored_rows_preserved",
                trajectory_id=tid,
                stage_number=stage_number,
                preserved=preserved,
                milestone_count=len(milestones),
                would_have_been_light=light,
            )
        if light and preserved < len(milestones):
            emit_json(
                log,
                logging.INFO,
                "derivation.light_stage",
                trajectory_id=tid,
                stage_number=stage_number,
                milestone_count=len(milestones) - preserved,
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
