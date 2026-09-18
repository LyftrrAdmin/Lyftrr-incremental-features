from typing import Any, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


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
    start_level_id: Optional[str] = None
    target_level_id: Optional[str] = None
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


class TrajectoryBatchRequest(BaseModel):
    """Fetch full catalog rows by primary key (same shape as legacy RAG ``sources``)."""

    trajectory_ids: List[str] = Field(
        ...,
        min_length=1,
        max_length=50,
        description="One or more trajectory_id values from the catalog.",
    )

    @field_validator("trajectory_ids")
    @classmethod
    def _non_empty_ids(cls, v: List[str]) -> List[str]:
        out = [x.strip() for x in v if x and str(x).strip()]
        if not out:
            raise ValueError("at least one non-empty trajectory_id is required")
        return out


class TrajectorySourcesResponse(BaseModel):
    """Batch lookup: full TrajectorySearchItem list (includes embedded ``document``)."""

    retrieval_count: int = Field(
        ...,
        description="Number of paths returned (matches ``len(sources)``).",
    )
    sources: List[TrajectorySearchItem] = Field(default_factory=list)


class TrajectoryRAGHit(BaseModel):
    """One retrieved or generated path referenced by the RAG answer (compact client payload)."""

    trajectory_id: str
    is_generated: bool = False
    score: float = Field(
        0.0,
        description="Match strength 0–1 for catalog hits; 0.0 for on-demand generated paths.",
    )


class TrajectoryRAGRequest(BaseModel):
    """Retrieve trajectories with the same filters as /search, then answer with the chat LLM."""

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
    brief_answer: bool = Field(
        default=False,
        description="Ask the model for a shorter answer (lower output tokens / cost).",
    )
    include_token_stats: bool = Field(
        default=False,
        description="Include JSON vs TOON tiktoken stats in the response (extra CPU; omit for smaller payloads).",
    )
    min_rank: Optional[float] = Field(
        default=None,
        description=(
            "Override env TRAJECTORY_RAG_MIN_RANK: if the best hit ranks below this (0–100), "
            "discard it and generate a new trajectory like /orchestrate miss. "
            "Use 0 to disable weak-hit replacement."
        ),
    )
    full_documents_in_context: bool = Field(
        default=False,
        description=(
            "If true, include full catalog JSON in the LLM CONTEXT (very large). "
            "Default false: only ids, titles, tags, rank, and embedding excerpt — much cheaper."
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
    trajectories: List[TrajectoryRAGHit] = Field(
        default_factory=list,
        description="Paths used as CONTEXT for the answer (ids + match score only).",
    )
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


RAGJobState = Literal["queued", "processing", "completed", "failed"]


class RAGJobEnqueueResponse(BaseModel):
    """Return value for ``POST /trajectories/rag/jobs``."""

    job_id: str
    status: Literal["queued"] = "queued"


class RAGJobStatusResponse(BaseModel):
    """Poll ``GET /trajectories/rag/jobs/{job_id}`` until status is completed or failed."""

    job_id: str
    status: RAGJobState
    progress_percent: int = Field(0, ge=0, le=100, description="Approximate progress while running")
    message: str = Field(
        "",
        description="Human-readable step (e.g. searching catalog, calling LLM).",
    )
    retry_count: int = Field(
        0,
        description="How many times this job was re-queued after failure (POST .../retry).",
    )
    result: Optional[TrajectoryRAGResponse] = None
    error: Optional[str] = None
    created_at: str
    updated_at: str


class RAGJobRetryResponse(BaseModel):
    """Return value for ``POST /trajectories/rag/jobs/{job_id}/retry`` (failed jobs only)."""

    job_id: str
    status: Literal["queued"] = "queued"
    retry_count: int = Field(0, description="Updated retry counter after this enqueue")
