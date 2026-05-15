"""RAG background jobs: Redis job records + Celery workers."""

from __future__ import annotations

import logging
from typing import Optional

from ..celery_app import celery_app
from ..observability import emit_json
from ..schemas import TrajectoryRAGRequest
from .rag_job_store import RAGJobRecord, create_job, get_job as store_get_job, retry_prepare

log = logging.getLogger("app.rag_jobs")

TASK_NAME = "app.tasks.rag_job.run_rag_job_task"


async def create_queued_job(request: TrajectoryRAGRequest) -> RAGJobRecord:
    rec = await create_job(request)
    celery_app.send_task(
        TASK_NAME,
        args=[rec.job_id, request.model_dump(mode="json")],
    )
    emit_json(log, logging.INFO, "rag.job.celery_enqueued", task=TASK_NAME, job_id=rec.job_id)
    return rec


async def get_job(job_id: str) -> Optional[RAGJobRecord]:
    return await store_get_job(job_id)


async def retry_failed_job(job_id: str) -> RAGJobRecord:
    rec = await retry_prepare(job_id)
    assert rec.request is not None
    celery_app.send_task(
        TASK_NAME,
        args=[rec.job_id, rec.request.model_dump(mode="json")],
    )
    emit_json(
        log,
        logging.INFO,
        "rag.job.celery_retry_enqueued",
        task=TASK_NAME,
        job_id=rec.job_id,
        retry_count=rec.retry_count,
    )
    return rec
