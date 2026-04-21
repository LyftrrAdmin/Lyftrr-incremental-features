from typing import Any, List, Optional
from pydantic import BaseModel, Field


class AlternateTitles(BaseModel):
    """Alternate job titles for start vs target roles (maps to catalog start/target role aliases)."""

    start: List[str] = Field(default_factory=list)
    target: List[str] = Field(default_factory=list)


class TrajectorySearchItem(BaseModel):
    """Summary fields for list views plus the full stored catalog object (see `document`)."""

    trajectory_id: str
    title: str
    subtitle: Optional[str] = None
    start_title: Optional[str] = None
    target_title: Optional[str] = None
    alternate_titles: AlternateTitles = Field(
        default_factory=AlternateTitles,
        description="Known aliases for start and target roles",
    )
    industry: Optional[str] = None
    function: Optional[str] = None
    transition_type: Optional[str] = None
    career_stage: Optional[str] = None
    tags: List[str] = Field(default_factory=list)
    rank: float = 0.0
    document: dict[str, Any] = Field(
        ...,
        description="Full trajectory JSON as stored in the catalog (same shape as sample_trajectories.json items).",
    )


class TrajectorySearchResponse(BaseModel):
    query: str
    count: int
    results: List[TrajectorySearchItem]


class TrajectoryDetailResponse(BaseModel):
    trajectory_id: str
    document: dict[str, Any]


class TrajectoryRAGRequest(BaseModel):
    """Retrieve trajectories with the same filters as /search, then answer with Ollama."""

    q: str = Field(..., min_length=1, description="Search query — also passed to the LLM")
    industry: Optional[str] = None
    transition_type: Optional[str] = None
    career_stage: Optional[str] = None
    tags: Optional[List[str]] = Field(default=None)
    limit: int = Field(8, ge=1, le=20, description="Top documents to inject as retrieval context")


class TrajectoryRAGResponse(BaseModel):
    query: str
    answer: str
    model: Optional[str] = None
    retrieval_count: int = 0
    sources: List[TrajectorySearchItem] = Field(default_factory=list)
