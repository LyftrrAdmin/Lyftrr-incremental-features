"""Run RAG pipeline in Celery worker process (one asyncio.run per task)."""

from __future__ import annotations

import logging

from fastapi import HTTPException

from ..db import close_pool, get_pool
from ..llm.factory import get_chat_provider, get_embedding_provider
from ..observability import correlation_id_var, emit_json, job_id_var
from ..schemas import TrajectoryRAGRequest
from .rag_execute import run_rag_pipeline
from .rag_job_store import close_store_redis, get_job, patch_job

log = logging.getLogger("app.rag_job_runner")


async def run_rag_job_async(job_id: str, request_dict: dict) -> None:
    # Each Celery task uses asyncio.run() → a new event loop per task. Cached LLM
    # clients (google.genai aio) stay bound to the previous closed loop → "Event loop is closed".
    get_chat_provider.cache_clear()
    get_embedding_provider.cache_clear()

    body = TrajectoryRAGRequest.model_validate(request_dict)
    await get_pool()
    rec0 = await get_job(job_id)
    worker_correlation = (rec0.correlation_id if rec0 else None) or ""
    c_ctx = correlation_id_var.set(worker_correlation)
    j_ctx = job_id_var.set(job_id)
    try:
        await patch_job(
            job_id,
            status="processing",
            progress_percent=5,
            message="Processing started",
        )
        emit_json(log, logging.INFO, "rag.job.worker_started", celery_job_key=job_id)

        async def progress(pct: int, msg: str) -> None:
            await patch_job(job_id, progress_percent=pct, message=msg)
            emit_json(
                log,
                logging.INFO,
                "rag.job.progress",
                progress_percent=pct,
                pipeline_message=msg,
            )

        try:
            out = await run_rag_pipeline(body, progress=progress)
            await patch_job(
                job_id,
                status="completed",
                progress_percent=100,
                message="Completed",
                result=out,
            )
            emit_json(
                log,
                logging.INFO,
                "rag.job.worker_completed",
                retrieval_count=out.retrieval_count,
                answer_len=len(out.answer or ""),
            )
        except HTTPException as he:
            detail = he.detail if isinstance(he.detail, str) else str(he.detail)
            emit_json(
                log,
                logging.WARNING,
                "rag.job.worker_http_error",
                status_code=he.status_code,
                error_detail=detail[:500],
            )
            await patch_job(
                job_id,
                status="failed",
                message="Failed",
                error=detail,
            )
        except Exception as e:  # noqa: BLE001
            emit_json(
                log,
                logging.ERROR,
                "rag.job.worker_error",
                error=str(e)[:500],
            )
            log.exception("RAG job %s error", job_id)
            await patch_job(
                job_id,
                status="failed",
                message="Failed",
                error=str(e),
            )
    finally:
        job_id_var.reset(j_ctx)
        correlation_id_var.reset(c_ctx)
        await close_pool()
        await close_store_redis()
