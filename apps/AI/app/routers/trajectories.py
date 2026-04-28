from typing import List, Optional

from fastapi import APIRouter, HTTPException, Query

from ..db import get_pool
from ..schemas import (
    RAGJobEnqueueResponse,
    RAGJobRetryResponse,
    RAGJobStatusResponse,
    TrajectoryBatchRequest,
    TrajectoryDetailResponse,
    TrajectoryRAGRequest,
    TrajectoryRAGResponse,
    TrajectorySearchResponse,
    TrajectorySourcesResponse,
)
from ..services.rag_execute import run_rag_pipeline
from ..services.rag_jobs import (
    create_queued_job,
    get_job,
    retry_failed_job,
    spawn_rag_job,
)
from ..services.trajectory_retrieval import (
    _document_payload,
    fetch_trajectories_by_ids,
    fetch_trajectory_search,
)

router = APIRouter(prefix="/trajectories", tags=["trajectories"])


@router.get("/search", response_model=TrajectorySearchResponse)
async def search_trajectories(
    q: Optional[str] = Query(None, description="Full-text + title / alias matching"),
    industry: Optional[str] = Query(None),
    transition_type: Optional[str] = Query(None),
    career_stage: Optional[str] = Query(None),
    tags: Optional[List[str]] = Query(None),
    limit: int = Query(20, ge=1, le=50),
):
    pool = await get_pool()
    async with pool.acquire() as conn:
        q_trim, results, _ = await fetch_trajectory_search(
            conn,
            q=q,
            industry=industry,
            transition_type=transition_type,
            career_stage=career_stage,
            tags=tags,
            limit=limit,
            include_embedding_text=False,
        )
    return TrajectorySearchResponse(query=q_trim, count=len(results), results=results)


@router.post("/batch", response_model=TrajectorySourcesResponse)
async def batch_trajectories(body: TrajectoryBatchRequest):
    """Return full trajectory rows (legacy RAG ``sources`` shape) for one or more ids."""
    pool = await get_pool()
    async with pool.acquire() as conn:
        by_id = await fetch_trajectories_by_ids(conn, body.trajectory_ids)
    sources = []
    for tid in body.trajectory_ids:
        item = by_id.get(tid)
        if item is not None:
            sources.append(item)
    return TrajectorySourcesResponse(retrieval_count=len(sources), sources=sources)


@router.post("/rag", response_model=TrajectoryRAGResponse)
async def rag_trajectories(body: TrajectoryRAGRequest):
    """Synchronous RAG (same request body as ``/rag/jobs``)."""
    return await run_rag_pipeline(body)


@router.post("/rag/jobs", response_model=RAGJobEnqueueResponse)
async def enqueue_rag_job(body: TrajectoryRAGRequest):
    """Enqueue RAG in the background; poll ``GET /rag/jobs/{job_id}`` for status and result."""
    rec = await create_queued_job(body)
    spawn_rag_job(rec.job_id, body)
    return RAGJobEnqueueResponse(job_id=rec.job_id, status="queued")


@router.post("/rag/jobs/{job_id}/retry", response_model=RAGJobRetryResponse)
async def retry_rag_job(job_id: str):
    """Re-run a **failed** job with the same request body (same ``job_id``)."""
    rec = await retry_failed_job(job_id)
    return RAGJobRetryResponse(
        job_id=rec.job_id,
        status="queued",
        retry_count=rec.retry_count,
    )


@router.get("/rag/jobs/{job_id}", response_model=RAGJobStatusResponse)
async def get_rag_job_status(job_id: str):
    rec = await get_job(job_id)
    if rec is None:
        raise HTTPException(status_code=404, detail="Job not found")
    return RAGJobStatusResponse(
        job_id=rec.job_id,
        status=rec.status,
        progress_percent=rec.progress_percent,
        message=rec.message,
        retry_count=rec.retry_count,
        result=rec.result,
        error=rec.error,
        created_at=rec.created_at,
        updated_at=rec.updated_at,
    )


@router.get("/{trajectory_id}", response_model=TrajectoryDetailResponse)
async def get_trajectory(trajectory_id: str):
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT trajectory_id, document FROM career_trajectories WHERE trajectory_id = $1",
            trajectory_id,
        )
    if not row:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    return TrajectoryDetailResponse(
        trajectory_id=row["trajectory_id"],
        document=_document_payload(row["document"]),
    )
