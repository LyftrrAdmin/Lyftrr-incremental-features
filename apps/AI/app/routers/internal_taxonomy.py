"""Internal taxonomy routes — role resolution and editorial assist."""

from __future__ import annotations

import asyncio
import logging
from typing import Optional

from fastapi import APIRouter, Header, HTTPException

from ..config import get_settings
from ..db import get_pool
from ..observability import emit_json
from ..internal_taxonomy_schemas import (
    ApplyAliasRequest,
    ApplyAliasResponse,
    ProposeAliasRequest,
    ProposeAliasResponse,
    ResolveProfileRolesRequest,
    ResolveProfileRolesResponse,
    ResolvedLevelDTO,
)
from ..services.taxonomy.alias_writer import apply_alias
from ..services.taxonomy.role_resolution import resolve_profile_roles
from ..services.taxonomy.taxonomy_assist import propose_taxonomy_alias

log = logging.getLogger("app.routers.internal_taxonomy")

router = APIRouter(prefix="/internal/taxonomy", tags=["internal-taxonomy"])


def _require_internal_key(x_internal_api_key: Optional[str]) -> None:
    expected = (get_settings().lyftrr_internal_api_key or "").strip()
    if not expected:
        raise HTTPException(status_code=503, detail="Internal API key not configured")
    if not x_internal_api_key or x_internal_api_key != expected:
        raise HTTPException(status_code=401, detail="Unauthorized")


def _to_dto(resolved) -> ResolvedLevelDTO | None:
    if resolved is None:
        return None
    return ResolvedLevelDTO(
        level_id=resolved.level.level_id,
        track_id=resolved.level.track_id,
        ordinal=resolved.level.ordinal,
        canonical_title=resolved.level.canonical_title,
        confidence=resolved.confidence,
        method=resolved.method,
        score=resolved.score,
    )


async def _synthesize_current_leg(body: ResolveProfileRolesRequest) -> ResolvedLevelDTO | None:
    """Synthesize a level for an unresolved *current* title, or return None.

    This is a stage *after* the resolver, not a tier inside it. The resolver
    stays synchronous, pure, offline and deterministic; everything that needs a
    connection, an event loop or a network call lives here.

    Never called for the target leg. An aspirational "CTO" must stay unresolved
    or the Reality Check silently scores the goal against the user's own level.
    """
    from ..services.taxonomy.loader import get_level_by_id, load_taxonomy_from_postgres
    from ..services.taxonomy.role_synthesis import _model_id, synthesize_level
    from ..services.taxonomy.synthetic_level_writer import write_synthetic_level

    years = body.years_experience if body.years_experience and body.years_experience > 0 else None
    pool = await get_pool()
    async with pool.acquire() as conn:
        synthesized = await synthesize_level(
            conn,
            body.current_role,
            industry=body.industry or None,
            professional_function=body.professional_function or None,
            years_experience=years,
            skill_keys=body.skill_keys,
            user_id=body.user_id,
        )
        if synthesized is None:
            return None

        written = await write_synthetic_level(
            conn,
            title=body.current_role,
            synthesized=synthesized,
            model=_model_id(),
            user_id=body.user_id,
        )
        if written is None:
            return None

        # The write invalidated every loader index, and a bare invalidation is
        # not enough here: the next lazy load falls back to the JSON file baked
        # into the image, which by construction contains no synthetic rows. So
        # the row would exist in Postgres and be invisible to this process, and
        # the title would never reach tier 1 until a restart. Reload from the
        # same connection instead, while we still hold it.
        reloaded = await load_taxonomy_from_postgres(conn)

    # Hydrate through the loader so the leg is an ordinary resolved level from
    # here on -- same DTO, same downstream code path, nothing special-cased.
    level = get_level_by_id(written.level_id)
    if level is None:
        # The rows are committed, so report the level we wrote rather than
        # discarding a successful synthesis over a cache miss. Worth knowing
        # about, though: it means this process will not resolve the title on
        # tier 1 until it reloads.
        emit_json(
            log,
            logging.WARNING,
            "taxonomy.synthesis.hydration_missed",
            level_id=written.level_id,
            postgres_reload=reloaded,
        )
        return ResolvedLevelDTO(
            level_id=written.level_id,
            track_id=written.track_id,
            ordinal=written.ordinal,
            canonical_title=written.canonical_title,
            confidence="low",
            method="llm_synthesized",
            score=0.0,
        )

    return ResolvedLevelDTO(
        level_id=level.level_id,
        track_id=level.track_id,
        ordinal=level.ordinal,
        canonical_title=level.canonical_title,
        # Hard-coded, not self-reported by the model: a model's own confidence is
        # not evidence, and 'low' is what keeps the editorial-proposal trigger
        # firing on the backend so a human eventually reviews this row.
        confidence="low",
        method="llm_synthesized",
        score=0.0,
    )


@router.post("/resolve-profile-roles", response_model=ResolveProfileRolesResponse)
async def resolve_profile_roles_route(
    body: ResolveProfileRolesRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> ResolveProfileRolesResponse:
    """Resolve current/target role titles to taxonomy level IDs."""
    _require_internal_key(x_internal_api_key)
    years = body.years_experience if body.years_experience and body.years_experience > 0 else None
    roles = resolve_profile_roles(
        body.current_role,
        body.target_role if body.resolve_target else "",
        skill_keys=body.skill_keys,
        years_experience=years,
        skill_proficiency=body.skill_proficiency or None,
        industry=body.industry or None,
        professional_function=body.professional_function or None,
    )
    current = _to_dto(roles.start_resolution)

    # Both flags, not either: the per-request opt-in and the service-wide kill
    # switch. And only when the resolver itself came back empty -- synthesis
    # never overrides a resolution.
    if (
        current is None
        and body.allow_synthesis
        and get_settings().role_synthesis_enabled
        and (body.current_role or "").strip()
    ):
        timeout = float(get_settings().role_synthesis_timeout_seconds or 8.0)
        try:
            current = await asyncio.wait_for(_synthesize_current_leg(body), timeout=timeout)
        except asyncio.TimeoutError:
            # Benign by design. If the transaction committed before the timeout
            # fired, the next /next call resolves the title on tier 1 with no
            # LLM call; if it did not, nothing was written.
            emit_json(
                log,
                logging.WARNING,
                "taxonomy.synthesis.timeout",
                timeout_seconds=timeout,
            )
            current = None
        except Exception as exc:
            # A failed synthesis must degrade to today's behaviour, never to a
            # 500: the caller's fallback for an unresolved leg already exists.
            #
            # Emit the countable event as well as the traceback. Found the hard
            # way on dev: a write that failed on a missing column logged a
            # traceback and nothing else, so `taxonomy.synthesis.failed` stayed
            # at zero while every request was failing -- and that event is what
            # the runbook's failure-rate alert reads. A degradation nobody can
            # count is indistinguishable from the feature being switched off.
            emit_json(
                log,
                logging.ERROR,
                "taxonomy.synthesis.failed",
                reason="stage_error",
                error=type(exc).__name__,
            )
            log.exception("taxonomy.synthesis stage failed")
            current = None

    return ResolveProfileRolesResponse(
        current=current,
        target=_to_dto(roles.target_resolution) if body.resolve_target else None,
    )


@router.post("/propose-alias", response_model=ProposeAliasResponse)
async def propose_alias_route(
    body: ProposeAliasRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> ProposeAliasResponse:
    """Suggest taxonomy extension for an unresolved role title (editorial queue)."""
    _require_internal_key(x_internal_api_key)
    result = propose_taxonomy_alias(
        body.title,
        skill_keys=body.skill_keys,
        years_experience=body.years_experience,
        industry=body.industry,
        near_match_level_ids=body.near_match_level_ids,
    )
    return ProposeAliasResponse(**result)


@router.post("/apply-alias", response_model=ApplyAliasResponse)
async def apply_alias_route(
    body: ApplyAliasRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> ApplyAliasResponse:
    """Make an approved alias live, without waiting for a container restart.

    Refuses rather than reassigning when the normalized key already belongs to
    another level: taking a title away from its current owner would silently
    move every profile resolved through it.
    """
    _require_internal_key(x_internal_api_key)
    pool = await get_pool()
    async with pool.acquire() as conn:
        result = await apply_alias(conn, level_id=body.level_id, alias=body.alias)
    return ApplyAliasResponse(
        applied=result.applied,
        alias_key=result.alias_key,
        level_id=result.level_id,
        collided_with=result.collided_with,
        reason=result.reason,
    )
