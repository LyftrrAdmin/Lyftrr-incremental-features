from typing import Any, List, Optional
from pydantic import BaseModel, Field


class TrajectorySearchItem(BaseModel):
    trajectory_id: str
    title: str
    subtitle: Optional[str] = None
    start_title: Optional[str] = None
    target_title: Optional[str] = None
    industry: Optional[str] = None
    function: Optional[str] = None
    transition_type: Optional[str] = None
    career_stage: Optional[str] = None
    tags: List[str] = Field(default_factory=list)
    rank: float = 0.0


class TrajectorySearchResponse(BaseModel):
    query: str
    count: int
    results: List[TrajectorySearchItem]


class TrajectoryDetailResponse(BaseModel):
    trajectory_id: str
    document: dict[str, Any]
