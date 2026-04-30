"""Celery tasks for RAG jobs."""

from __future__ import annotations

import asyncio
import logging

from ..celery_app import celery_app

log = logging.getLogger("app.tasks.rag_job")


@celery_app.task(name="app.tasks.rag_job.run_rag_job_task")
def run_rag_job_task(job_id: str, request_dict: dict) -> None:
    from ..services.rag_job_runner import run_rag_job_async

    asyncio.run(run_rag_job_async(job_id, request_dict))
