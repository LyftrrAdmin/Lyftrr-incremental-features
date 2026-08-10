"""Internal BFF-only Pulse routes. Protected by ``LYFTRR_INTERNAL_API_KEY``."""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from ..config import get_settings
from ..pulse.service import generate_day_set, refresh_for_event

router = APIRouter(prefix="/internal/pulse", tags=["internal-pulse"])


def _require_internal_key(x_internal_api_key: Optional[str]) -> None:
    expected = (get_settings().lyftrr_internal_api_key or "").strip()
    if not expected:
        raise HTTPException(status_code=503, detail="Internal API key not configured")
    if not x_internal_api_key or x_internal_api_key != expected:
        raise HTTPException(status_code=401, detail="Unauthorized")


class GeneratePulseRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    user_id: str = Field(..., alias="userId")
    day_key: str = Field(..., alias="dayKey")
    timezone: str = "Asia/Kolkata"
    context: Dict[str, Any] = Field(default_factory=dict)


class RefreshPulseRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    user_id: str = Field(..., alias="userId")
    event_type: str = Field(..., alias="eventType")
    entity_id: str = Field(..., alias="entityId")
    context: Dict[str, Any] = Field(default_factory=dict)


@router.post("/generate")
async def generate_pulse(
    body: GeneratePulseRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> Dict[str, List[Dict[str, Any]]]:
    _require_internal_key(x_internal_api_key)
    insights = await generate_day_set(
        user_id=body.user_id,
        day_key=body.day_key,
        timezone=body.timezone,
        context=body.context,
    )
    return {"insights": insights}


@router.post("/refresh")
async def refresh_pulse(
    body: RefreshPulseRequest,
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> Dict[str, List[Dict[str, Any]]]:
    _require_internal_key(x_internal_api_key)
    insights = await refresh_for_event(
        user_id=body.user_id,
        event_type=body.event_type,
        entity_id=body.entity_id,
        context=body.context,
    )
    return {"insights": insights}
