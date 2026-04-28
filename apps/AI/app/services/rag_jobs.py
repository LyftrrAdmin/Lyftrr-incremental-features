"""In-memory RAG background jobs (single process; use Redis/queue for multi-replica)."""

from __future__ import annotations

import asyncio
import logging
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from fastapi import HTTPException

from ..schemas import TrajectoryRAGRequest, TrajectoryRAGResponse
from .rag_execute import run_rag_pipeline

log = logging.getLogger("app.rag_jobs")

RAGJobStatus = str  # queued | processing | completed | failed

_lock = asyncio.Lock()
_jobs: Dict[str, "RAGJobRecord"] = {}


def _iso_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


@dataclass
class RAGJobRecord:
    job_id: str
    status: RAGJobStatus
    progress_percent: int
    message: str
    result: Optional[TrajectoryRAGResponse] = None
    error: Optional[str] = None
    created_at: str = field(default_factory=_iso_now)
    updated_at: str = field(default_factory=_iso_now)


def _new_id() -> str:
    return f"ragjob_{uuid.uuid4().hex[:20]}"


async def create_queued_job() -> RAGJobRecord:
    job_id = _new_id()
    rec = RAGJobRecord(
        job_id=job_id,
        status="queued",
        progress_percent=0,
        message="Job queued",
    )
    async with _lock:
        _jobs[job_id] = rec
    return rec


async def get_job(job_id: str) -> Optional[RAGJobRecord]:
    async with _lock:
        return _jobs.get(job_id)


async def _update(
    job_id: str,
    *,
    status: Optional[RAGJobStatus] = None,
    progress_percent: Optional[int] = None,
    message: Optional[str] = None,
    result: Any = None,
    error: Any = None,
) -> None:
    async with _lock:
        rec = _jobs.get(job_id)
        if rec is None:
            return
        if status is not None:
            rec.status = status
        if progress_percent is not None:
            rec.progress_percent = max(0, min(100, progress_percent))
        if message is not None:
            rec.message = message
        if result is not None:
            rec.result = result
        if error is not None:
            if isinstance(error, str):
                rec.error = error
            else:
                rec.error = str(error)
        rec.updated_at = _iso_now()


async def _run_job(job_id: str, body: TrajectoryRAGRequest) -> None:
    await _update(
        job_id,
        status="processing",
        progress_percent=5,
        message="Processing started",
    )

    async def progress(pct: int, msg: str) -> None:
        await _update(
            job_id,
            progress_percent=pct,
            message=msg,
        )

    try:
        out = await run_rag_pipeline(body, progress=progress)
        await _update(
            job_id,
            status="completed",
            progress_percent=100,
            message="Completed",
            result=out,
        )
    except HTTPException as he:
        detail = he.detail
        if not isinstance(detail, str):
            detail = str(detail)
        log.warning("RAG job %s failed: %s", job_id, detail)
        await _update(
            job_id,
            status="failed",
            message="Failed",
            error=detail,
        )
    except Exception as e:  # noqa: BLE001
        log.exception("RAG job %s error", job_id)
        await _update(
            job_id,
            status="failed",
            message="Failed",
            error=str(e),
        )


def spawn_rag_job(job_id: str, body: TrajectoryRAGRequest) -> None:
    """Fire-and-forget task on the current event loop."""
    asyncio.create_task(_run_job(job_id, body))
