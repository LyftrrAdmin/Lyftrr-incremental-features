"""Internal BFF-only routes (Node worker). Protected by ``LYFTRR_INTERNAL_API_KEY``."""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from ..config import get_settings
from ..services.bff_trajectory_catalog import (
    generate_path_cards_for_profile,
    milestones_payload_for_catalog_id,
    profile_from_body,
    refine_trajectory_milestones,
)

router = APIRouter(prefix="/internal/trajectory", tags=["internal-trajectory"])


class ProfileSnapshot(BaseModel):
    current_role: str = ""
    target_role: str = ""
    years_experience: int = 0
    skills: List[str] = Field(default_factory=list)
    industry: str = ""
    career_ambition: Optional[str] = None
    target_timeline: Optional[str] = None


class GeneratePathsRequest(BaseModel):
    profile: ProfileSnapshot


class GenerateMilestonesRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    catalog_trajectory_id: str = Field(
        ...,
        alias="catalogTrajectoryId",
        description="``career_trajectories.trajectory_id`` from the selected path card",
    )
    profile: ProfileSnapshot


class RefineTrajectoryRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    profile: ProfileSnapshot
    refinement_request: Dict[str, Any] = Field(alias="refinementRequest")
    current_trajectory: Dict[str, Any] = Field(alias="currentTrajectory")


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
    payload = await milestones_payload_for_catalog_id(body.catalog_trajectory_id, p)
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
