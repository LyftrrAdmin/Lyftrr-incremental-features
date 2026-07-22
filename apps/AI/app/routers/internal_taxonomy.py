"""Internal taxonomy routes — role resolution and editorial assist."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Header, HTTPException

from ..config import get_settings
from ..internal_taxonomy_schemas import (
    ProposeAliasRequest,
    ProposeAliasResponse,
    ResolveProfileRolesRequest,
    ResolveProfileRolesResponse,
    ResolvedLevelDTO,
)
from ..services.taxonomy.role_resolution import resolve_profile_roles
from ..services.taxonomy.taxonomy_assist import propose_taxonomy_alias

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
    return ResolveProfileRolesResponse(
        current=_to_dto(roles.start_resolution),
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
