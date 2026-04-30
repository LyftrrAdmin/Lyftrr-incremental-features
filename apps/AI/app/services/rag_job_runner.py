"""Run RAG pipeline in Celery worker process (one asyncio.run per task)."""

from __future__ import annotations

import logging

from fastapi import HTTPException

from ..db import close_pool, get_pool
from ..llm.factory import get_chat_provider, get_embedding_provider
from ..schemas import TrajectoryRAGRequest
from .rag_execute import run_rag_pipeline
from .rag_job_store import close_store_redis, patch_job

log = logging.getLogger("app.rag_job_runner")


async def run_rag_job_async(job_id: str, request_dict: dict) -> None:
    # Each Celery task uses asyncio.run() → a new event loop per task. Cached LLM
    # clients (google.genai aio) stay bound to the previous closed loop → "Event loop is closed".
    get_chat_provider.cache_clear()
    get_embedding_provider.cache_clear()

    body = TrajectoryRAGRequest.model_validate(request_dict)
    await get_pool()
    try:
        await patch_job(
            job_id,
            status="processing",
            progress_percent=5,
            message="Processing started",
        )

        async def progress(pct: int, msg: str) -> None:
            await patch_job(job_id, progress_percent=pct, message=msg)

        try:
            out = await run_rag_pipeline(body, progress=progress)
            await patch_job(
                job_id,
                status="completed",
                progress_percent=100,
                message="Completed",
                result=out,
            )
        except HTTPException as he:
            detail = he.detail if isinstance(he.detail, str) else str(he.detail)
            log.warning("RAG job %s failed: %s", job_id, detail)
            await patch_job(
                job_id,
                status="failed",
                message="Failed",
                error=detail,
            )
        except Exception as e:  # noqa: BLE001
            log.exception("RAG job %s error", job_id)
            await patch_job(
                job_id,
                status="failed",
                message="Failed",
                error=str(e),
            )
    finally:
        await close_pool()
        await close_store_redis()
