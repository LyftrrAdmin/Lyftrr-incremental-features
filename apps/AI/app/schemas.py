from typing import Any, List, Literal, Optional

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
    context_format: Literal["toon", "plain"] = Field(
        default="toon",
        description=(
            "How to serialize retrieved paths into the LLM prompt: "
            "`toon` uses Token-Oriented Object Notation (fewer tokens than JSON); "
            "`plain` joins embedding excerpts with --- separators."
        ),
    )


class RAGContextTokenStats(BaseModel):
    """Approximate prompt-token comparison: compact JSON vs TOON (same tiktoken encoding)."""

    token_encoding: str = Field(
        ...,
        description="tiktoken encoding used for both JSON and TOON counts (e.g. o200k_base).",
    )
    json_tokens: int = Field(
        ...,
        description="Token count for the same payload serialized as compact JSON.",
    )
    toon_tokens: int = Field(
        ...,
        description="Token count for the TOON serialization of the retrieved_paths payload.",
    )
    tokens_saved: int = Field(
        ...,
        description="json_tokens minus toon_tokens (prompt-side savings on the context payload).",
    )
    savings_percent: float = Field(
        ...,
        description="100 * tokens_saved / json_tokens when json_tokens > 0.",
    )
    compact_json_characters: int = Field(
        ...,
        description="Character length of compact JSON (secondary size signal).",
    )
    toon_characters: int = Field(
        ...,
        description="Character length of the TOON string.",
    )


class TrajectoryRAGResponse(BaseModel):
    query: str
    answer: str
    model: Optional[str] = None
    retrieval_count: int = 0
    sources: List[TrajectorySearchItem] = Field(default_factory=list)
    context_format: Literal["toon", "plain"] = Field(
        default="toon",
        description="Format used for the retrieval CONTEXT block sent to the LLM.",
    )
    token_stats: Optional[RAGContextTokenStats] = Field(
        default=None,
        description=(
            "Populated when context_format is `toon` and metrics succeed: "
            "shows tiktoken counts for compact JSON vs TOON for the retrieved_paths payload."
        ),
    )
