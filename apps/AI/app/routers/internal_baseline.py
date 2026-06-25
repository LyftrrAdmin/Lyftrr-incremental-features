"""Internal baseline questionnaire routes (Node BFF). Protected by ``LYFTRR_INTERNAL_API_KEY``."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Header, HTTPException

from ..baseline.anchor_generator import generate_bars_ladder
from ..baseline.answer_scorer import score_answer
from ..baseline.rephrase import rephrase_bars_ladder
from ..baseline.session_planner import plan_session
from ..config import get_settings
from ..internal_baseline_schemas import (
    GenerateAnchorsRequest,
    GenerateAnchorsResponse,
    PlanSessionRequest,
    PlanSessionResponse,
    ScoreAnswerRequest,
    ScoreAnswerResponse,
)

router = APIRouter(prefix="/internal/baseline", tags=["internal-baseline"])


def _require_internal_key(x_internal_api_key: Optional[str]) -> None:
    expected = (get_settings().lyftrr_internal_api_key or "").strip()
    if not expected:
        raise HTTPException(status_code=503, detail="Internal API key not configured")
    if not x_internal_api_key or x_internal_api_key != expected:
        raise HTTPException(status_code=401, detail="Unauthorized")


@router.post("/generate-anchors", response_model=GenerateAnchorsResponse)
async def generate_anchors(
    body: GenerateAnchorsRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> GenerateAnchorsResponse:
    """Generate or return cached BARS anchors for one skill."""
    _require_internal_key(x_internal_api_key)
    ladder = await generate_bars_ladder(
        body.skill_key,
        body.domain_track,
        use_search=body.use_search,
        taxonomy_version=body.taxonomy_version,
        role_proficiency_target=body.role_proficiency_target,
    )
    if body.rephrase:
        ladder = await rephrase_bars_ladder(ladder)
    return GenerateAnchorsResponse(ladder=ladder)


@router.post("/plan-session", response_model=PlanSessionResponse)
async def plan_session_route(
    body: PlanSessionRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> PlanSessionResponse:
    """Order skills to assess (skip-known, core-first, borderline clarifiers)."""
    _require_internal_key(x_internal_api_key)
    plan = plan_session(
        body.expected_skills,
        body.known_skills,
        domain_track=body.domain_track,
        max_skills=body.max_skills,
    )
    return PlanSessionResponse(plan=plan)


@router.post("/score-answer", response_model=ScoreAnswerResponse)
async def score_answer_route(
    body: ScoreAnswerRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> ScoreAnswerResponse:
    """Map anchor selection to proficiency 0–3 with backend upsert payload."""
    _require_internal_key(x_internal_api_key)
    try:
        result = score_answer(
            body.skill_key,
            chosen_anchor_level=body.chosen_anchor_level,
            not_relevant=body.not_relevant,
            never_used=body.never_used,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return ScoreAnswerResponse(
        skill_key=result.skill_key,
        proficiency=result.proficiency,
        source=result.source,
        not_relevant=result.not_relevant,
        upsert=result.upsert,
    )
