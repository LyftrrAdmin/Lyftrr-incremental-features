"""Internal BFF-only routes (Node worker). Protected by ``LYFTRR_INTERNAL_API_KEY``."""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Header, HTTPException

from ..config import get_settings
from ..internal_trajectory_schemas import (
    CurateFocusRequest,
    CurateFocusResponse,
    DriftRegenRequest,
    DriftRegenResponse,
    GenerateMilestonesRequest,
    GeneratePathsRequest,
    ProfileSnapshot,
    RefineTrajectoryRequest,
    ScopedRecalcRequest,
    ScopedRecalcResponse,
    ThisWeekAction,
)
from ..services.bff_trajectory_catalog import (
    generate_path_cards_for_profile,
    profile_from_body,
    refine_trajectory_milestones,
)
from ..services.trajectory_milestone_fallback import milestones_payload_with_fallback
from ..services.trajectory_drift import drift_regen_trajectory
from ..services.trajectory_focus_curation import curate_focus_actions
from ..services.trajectory_scoped_recalc import scoped_recalc_stage

router = APIRouter(prefix="/internal/trajectory", tags=["internal-trajectory"])


def _require_internal_key(x_internal_api_key: Optional[str]) -> None:
    expected = (get_settings().lyftrr_internal_api_key or "").strip()
    if not expected:
        raise HTTPException(status_code=503, detail="Internal API key not configured")
    if not x_internal_api_key or x_internal_api_key != expected:
        raise HTTPException(status_code=401, detail="Unauthorized")


@router.post("/generate-paths")
async def generate_paths(
    body: GeneratePathsRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> Dict[str, Any]:
    """Return 3–4 path cards from lexical + optional dense catalog retrieval."""
    _require_internal_key(x_internal_api_key)
    p = profile_from_body(body.profile.model_dump())
    paths = await generate_path_cards_for_profile(p)
    return {"paths": paths}


@router.post("/generate-milestones")
async def generate_milestones(
    body: GenerateMilestonesRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> Dict[str, Any]:
    """Map a catalog trajectory document into stages, milestones, skills, and details cache."""
    _require_internal_key(x_internal_api_key)
    p = profile_from_body(body.profile.model_dump())
    payload = await milestones_payload_with_fallback(body.catalog_trajectory_id, p)
    if payload is None:
        raise HTTPException(status_code=404, detail="Catalog trajectory not found")
    return payload


@router.post("/refine")
async def refine_trajectory(
    body: RefineTrajectoryRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> Dict[str, Any]:
    """Adjust an existing milestone payload using refinement constraints (no new path cards)."""
    _require_internal_key(x_internal_api_key)
    profile = profile_from_body(body.profile.model_dump())
    return await refine_trajectory_milestones(
        profile,
        body.refinement_request,
        body.current_trajectory,
    )


@router.post("/curate-focus", response_model=CurateFocusResponse)
async def curate_focus(
    body: CurateFocusRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> CurateFocusResponse:
    """Return exactly three ranked focus actions for the current trajectory state."""
    _require_internal_key(x_internal_api_key)
    profile = profile_from_body(body.profile.model_dump())
    actions = curate_focus_actions(
        body.stages,
        profile=profile,
        pace=body.pace,
        details_cache=body.details_cache,
    )
    return CurateFocusResponse(
        thisWeekActions=[
            ThisWeekAction.model_validate(item) for item in actions
        ],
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
