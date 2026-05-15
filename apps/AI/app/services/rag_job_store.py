"""Redis-backed RAG job records (shared by FastAPI and Celery worker processes)."""

from __future__ import annotations

import json
import logging
import os
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional

import redis.asyncio as aioredis
from fastapi import HTTPException

from ..config import get_settings
from ..observability import correlation_id_var, emit_json
from ..schemas import TrajectoryRAGRequest, TrajectoryRAGResponse

log = logging.getLogger("app.rag_job_store")

KEY_PREFIX = "lyftrr:ragjob:"

_redis: Optional[aioredis.Redis] = None


def _iso_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _new_id() -> str:
    return f"ragjob_{uuid.uuid4().hex[:20]}"


@dataclass
class RAGJobRecord:
    job_id: str
    status: str
    progress_percent: int
    message: str
    request: Optional[TrajectoryRAGRequest] = None
    result: Optional[TrajectoryRAGResponse] = None
    error: Optional[str] = None
    retry_count: int = 0
    correlation_id: Optional[str] = None
    created_at: str = field(default_factory=_iso_now)
    updated_at: str = field(default_factory=_iso_now)


def _redis_url() -> str:
    raw = (os.environ.get("REDIS_URL") or "").strip()
    if raw:
        return raw
    return get_settings().redis_url.strip() or "redis://localhost:6379/0"


async def _client() -> aioredis.Redis:
    global _redis
    if _redis is None:
        _redis = aioredis.from_url(_redis_url(), decode_responses=True)
    return _redis


def _key(job_id: str) -> str:
    return f"{KEY_PREFIX}{job_id}"


async def _ttl_seconds() -> int:
    return max(60, int(get_settings().rag_job_ttl_seconds))


def _record_from_dict(d: dict[str, Any]) -> RAGJobRecord:
    req_raw = d.get("request")
    req = TrajectoryRAGRequest.model_validate(req_raw) if req_raw else None
    res_raw = d.get("result")
    res = TrajectoryRAGResponse.model_validate(res_raw) if res_raw else None
    corr_raw = d.get("correlation_id")
    return RAGJobRecord(
        job_id=str(d["job_id"]),
        status=str(d["status"]),
        progress_percent=int(d.get("progress_percent") or 0),
        message=str(d.get("message") or ""),
        request=req,
        result=res,
        error=d.get("error"),
        retry_count=int(d.get("retry_count") or 0),
        correlation_id=str(corr_raw) if corr_raw else None,
        created_at=str(d.get("created_at") or _iso_now()),
        updated_at=str(d.get("updated_at") or _iso_now()),
    )


def _record_to_dict(rec: RAGJobRecord) -> dict[str, Any]:
    return {
        "job_id": rec.job_id,
        "status": rec.status,
        "progress_percent": rec.progress_percent,
        "message": rec.message,
        "request": rec.request.model_dump(mode="json") if rec.request else None,
        "result": rec.result.model_dump(mode="json") if rec.result else None,
        "error": rec.error,
        "retry_count": rec.retry_count,
        "correlation_id": rec.correlation_id,
        "created_at": rec.created_at,
        "updated_at": rec.updated_at,
    }


async def _save(rec: RAGJobRecord) -> None:
    r = await _client()
    payload = json.dumps(_record_to_dict(rec), ensure_ascii=False, default=str)
    await r.set(_key(rec.job_id), payload, ex=await _ttl_seconds())


async def create_job(request: TrajectoryRAGRequest) -> RAGJobRecord:
    now = _iso_now()
    cid_raw = correlation_id_var.get()
    rec = RAGJobRecord(
        job_id=_new_id(),
        status="queued",
        progress_percent=0,
        message="Job queued",
        request=request.model_copy(deep=True),
        correlation_id=cid_raw if cid_raw else None,
        created_at=now,
        updated_at=now,
    )
    await _save(rec)
    emit_json(
        log,
        logging.INFO,
        "rag.job.created",
        job_id=rec.job_id,
        status=rec.status,
    )
    return rec


async def get_job(job_id: str) -> Optional[RAGJobRecord]:
    r = await _client()
    raw = await r.get(_key(job_id))
    if not raw:
        return None
    try:
        return _record_from_dict(json.loads(raw))
    except (json.JSONDecodeError, KeyError, TypeError) as e:
        log.warning("corrupt rag job key %s: %s", job_id, e)
        return None


async def patch_job(
    job_id: str,
    *,
    status: Optional[str] = None,
    progress_percent: Optional[int] = None,
    message: Optional[str] = None,
    result: Optional[TrajectoryRAGResponse] = None,
    error: Optional[str] = None,
    clear_error: bool = False,
    clear_result: bool = False,
) -> None:
    rec = await get_job(job_id)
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
        rec.error = None
    if clear_error:
        rec.error = None
    if clear_result:
        rec.result = None
    if error is not None:
        rec.error = error if isinstance(error, str) else str(error)
        rec.result = None
    rec.updated_at = _iso_now()
    await _save(rec)
    if status is not None or result is not None or error is not None:
        emit_json(
            log,
            logging.INFO,
            "rag.job.patch",
            job_id=job_id,
            status=rec.status,
            progress_percent=rec.progress_percent,
            has_result=rec.result is not None,
            has_error=rec.error is not None,
        )


async def retry_prepare(job_id: str) -> RAGJobRecord:
    """Validate and reset record for retry; caller enqueues Celery task."""
    rec = await get_job(job_id)
    if rec is None:
        raise HTTPException(status_code=404, detail="Job not found")
    if rec.status in ("queued", "processing"):
        raise HTTPException(
            status_code=409,
            detail=f"Job is still active (status={rec.status}); retry when failed or completed.",
        )
    if rec.status == "completed":
        raise HTTPException(
            status_code=409,
            detail="Job already completed; submit a new POST /trajectories/rag/jobs to run again.",
        )
    if rec.status != "failed":
        raise HTTPException(status_code=409, detail=f"Cannot retry from status: {rec.status}")
    if rec.request is None:
        raise HTTPException(status_code=400, detail="No stored request for this job; cannot retry.")
    rec.status = "queued"
    rec.progress_percent = 0
    rec.message = "Re-queued for retry"
    rec.error = None
    rec.result = None
    rec.retry_count = rec.retry_count + 1
    rec.updated_at = _iso_now()
    await _save(rec)
    return rec


async def close_store_redis() -> None:
    """Release async Redis client (API shutdown or between worker asyncio.run cycles)."""
    global _redis
    if _redis is not None:
        await _redis.aclose()
        _redis = None
