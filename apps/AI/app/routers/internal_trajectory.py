"""Internal BFF-only routes (Node worker). Protected by ``LYFTRR_INTERNAL_API_KEY``."""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Header, HTTPException

from ..config import get_settings
from ..llm.model_registry import use_model_override
from ..db import get_pool
from ..derivation import enrich_milestones_payload
from ..internal_trajectory_schemas import (
    CurateFocusRequest,
    CurateFocusResponse,
    DriftRegenRequest,
    DriftRegenResponse,
    EnrichDerivationsRequest,
    EnrichDerivationsResponse,
    GenerateMilestonesRequest,
    GeneratePathsRequest,
    GeneratePathsResponse,
    RefineTrajectoryRequest,
    RefineTrajectoryResponse,
    ScopedRecalcRequest,
    ScopedRecalcResponse,
    ThisWeekAction,
    TrajectorySummaryRequest,
    TrajectorySummaryResponse,
)
from ..services.bff_trajectory_catalog import (
    generate_paths_payload_for_profile,
    profile_from_body,
    refine_trajectory_milestones,
)
from ..services.trajectory_milestone_fallback import milestones_payload_with_fallback
from ..services.trajectory_retrieval import fetch_trajectories_by_ids
from ..services.trajectory_drift import drift_regen_trajectory
from ..services.trajectory_focus_llm import curate_focus_actions_llm_first
from ..services.trajectory_scoped_recalc import scoped_recalc_stage
from ..services.trajectory_summary import (
    CatalogNotFoundError,
    build_trajectory_summary,
)

router = APIRouter(prefix="/internal/trajectory", tags=["internal-trajectory"])


def _require_internal_key(x_internal_api_key: Optional[str]) -> None:
    expected = (get_settings().lyftrr_internal_api_key or "").strip()
    if not expected:
        raise HTTPException(status_code=503, detail="Internal API key not configured")
    if not x_internal_api_key or x_internal_api_key != expected:
        raise HTTPException(status_code=401, detail="Unauthorized")


@router.post("/generate-paths", response_model=GeneratePathsResponse)
async def generate_paths(
    body: GeneratePathsRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> GeneratePathsResponse:
    """Return 3–4 path cards plus Gap 4/13 aspiration ``realityCheck``."""
    _require_internal_key(x_internal_api_key)
    p = profile_from_body(body.profile.model_dump())
    with use_model_override(body.model):
        payload = await generate_paths_payload_for_profile(p)
    return GeneratePathsResponse.model_validate(payload)


@router.post("/generate-milestones")
async def generate_milestones(
    body: GenerateMilestonesRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> Dict[str, Any]:
    """Map a catalog trajectory document into stages, milestones, skills, and details cache."""
    _require_internal_key(x_internal_api_key)
    p = profile_from_body(body.profile.model_dump())
    with use_model_override(body.model):
        payload = await milestones_payload_with_fallback(body.catalog_trajectory_id, p)
    if payload is None:
        raise HTTPException(status_code=404, detail="Catalog trajectory not found")
    return payload


@router.post("/summary", response_model=TrajectorySummaryResponse)
async def trajectory_summary(
    body: TrajectorySummaryRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> TrajectorySummaryResponse:
    """Project pre-select Trajectory Summary sections from a catalog document."""
    _require_internal_key(x_internal_api_key)
    profile = None
    if body.profile is not None:
        profile = profile_from_body(body.profile.model_dump())
    try:
        payload = await build_trajectory_summary(body.catalog_trajectory_id, profile)
    except CatalogNotFoundError:
        raise HTTPException(status_code=404, detail="Catalog trajectory not found") from None
    return TrajectorySummaryResponse.model_validate(payload)


@router.post("/enrich-derivations", response_model=EnrichDerivationsResponse)
async def enrich_derivations(
    body: EnrichDerivationsRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> EnrichDerivationsResponse:
    """Derive milestone skill sets and tag activities (catalog ingest / cache warm)."""
    _require_internal_key(x_internal_api_key)
    if not body.stages:
        raise HTTPException(status_code=422, detail="stages required")
    catalog_doc = await _load_catalog_document_for_enrich(body.catalog_trajectory_id)
    payload = {
        "stages": body.stages,
        "detailsCache": body.details_cache,
    }
    enriched = await enrich_milestones_payload(
        payload,
        catalog_trajectory_id=body.catalog_trajectory_id,
        catalog_doc=catalog_doc or {},
    )
    return EnrichDerivationsResponse(
        stages=enriched.get("stages") or [],
        detailsCache=enriched.get("detailsCache") or {},
    )


async def _load_catalog_document_for_enrich(catalog_trajectory_id: str) -> dict[str, Any]:
    tid = catalog_trajectory_id.strip()
    if not tid:
        return {}
    pool = await get_pool()
    async with pool.acquire() as conn:
        by_id = await fetch_trajectories_by_ids(conn, [tid])
    item = by_id.get(tid)
    if item is None:
        return {}
    return dict(item.document or {})


@router.post("/refine", response_model=RefineTrajectoryResponse)
async def refine_trajectory(
    body: RefineTrajectoryRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> RefineTrajectoryResponse:
    """Adjust an existing milestone payload using refinement constraints (no new path cards)."""
    _require_internal_key(x_internal_api_key)
    profile = profile_from_body(body.profile.model_dump())
    with use_model_override(body.model):
        payload = await refine_trajectory_milestones(
            profile,
            body.refinement_request,
            body.current_trajectory,
        )
    return RefineTrajectoryResponse.model_validate(payload)


@router.post("/curate-focus", response_model=CurateFocusResponse)
async def curate_focus(
    body: CurateFocusRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> CurateFocusResponse:
    """Return exactly three ranked focus actions for the current trajectory state."""
    _require_internal_key(x_internal_api_key)
    profile = profile_from_body(body.profile.model_dump())
    actions, focus_source = await curate_focus_actions_llm_first(
        body.stages,
        profile=profile,
        pace=body.pace,
        details_cache=body.details_cache,
    )
    validated = [ThisWeekAction.model_validate(item) for item in actions]
    return CurateFocusResponse(
        thisWeekActions=validated,
        thisMonthActions=list(validated),
        focusSource=focus_source,
    )


@router.post("/scoped-recalc", response_model=ScopedRecalcResponse)
async def scoped_recalc(
    body: ScopedRecalcRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> ScopedRecalcResponse:
    """Recalculate one stage/section after a user event."""
    _require_internal_key(x_internal_api_key)
    profile = profile_from_body(body.profile.model_dump())
    result = await scoped_recalc_stage(
        profile,
        body.scope,
        body.trigger,
        body.current_trajectory,
        body.event_context,
    )
    return ScopedRecalcResponse.model_validate(result)


@router.post("/drift-regen", response_model=DriftRegenResponse)
async def drift_regen(
    body: DriftRegenRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> DriftRegenResponse:
    """Regenerate a full milestones payload using drift metadata."""
    _require_internal_key(x_internal_api_key)
    profile = profile_from_body(body.profile.model_dump())
    payload = await drift_regen_trajectory(
        profile,
        body.catalog_trajectory_id,
        body.drift_context,
        body.current_trajectory,
    )
    return DriftRegenResponse.model_validate(payload)
