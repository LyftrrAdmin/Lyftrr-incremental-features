"""Structured pipeline logging and request correlation (context vars)."""

from __future__ import annotations

import hashlib
import json
import logging
import re
import uuid
from contextvars import ContextVar
from typing import Any, Mapping, Optional

from .services.query_normalize import normalize_rag_query_fingerprint

_CORR_ID_RE = re.compile(r"^[A-Za-z0-9_.:-]{1,128}$")

correlation_id_var: ContextVar[Optional[str]] = ContextVar("correlation_id", default=None)
job_id_var: ContextVar[Optional[str]] = ContextVar("job_id", default=None)


def sanitize_correlation_id(
    raw: Optional[str],
    *,
    generate_if_missing: bool = True,
) -> str:
    """Normalize incoming request/correlation id; safe for logs and headers."""
    if raw is None:
        return str(uuid.uuid4()) if generate_if_missing else ""
    s = raw.strip()[:128]
    if not s:
        return str(uuid.uuid4()) if generate_if_missing else ""
    if _CORR_ID_RE.match(s):
        return s
    return str(uuid.uuid4()) if generate_if_missing else ""


def correlation_id_from_headers(headers: Mapping[str, str]) -> str:
    """Prefer X-Request-Id, then X-Correlation-Id (case-insensitive keys)."""
    lower = {k.lower(): v for k, v in headers.items()}
    return sanitize_correlation_id(
        lower.get("x-request-id") or lower.get("x-correlation-id"),
        generate_if_missing=True,
    )


def emit_json(
    logger: logging.Logger,
    level: int,
    event: str,
    **fields: Any,
) -> None:
    """Emit one JSON log line with correlation/job context when set."""
    payload: dict[str, Any] = {"event": event}
    cid = correlation_id_var.get()
    if cid:
        payload["correlation_id"] = cid
    jid = job_id_var.get()
    if jid:
        payload["job_id"] = jid
    for k, v in sorted(fields.items()):
        if v is not None:
            payload[k] = v
    logger.log(level, "%s", json.dumps(payload, default=str, ensure_ascii=False))


def search_query_shape(
    *,
    q_trimmed: str,
    limit: int,
    industry: Optional[str],
    transition_type: Optional[str],
    career_stage: Optional[str],
    tags: Optional[list[str]],
) -> dict[str, Any]:
    """Log-safe search/RAG query description (shape + fingerprint hash, not raw text)."""
    base = normalize_rag_query_fingerprint(q_trimmed)
    digest = (
        hashlib.sha256(base.encode("utf-8")).hexdigest()[:16]
        if base
        else ""
    )
    return {
        "q_len": len(q_trimmed or ""),
        "q_fp16": digest,
        "limit": limit,
        "filter_industry": industry,
        "filter_transition_type": transition_type,
        "filter_career_stage": career_stage,
        "filter_tags_count": len(tags or []),
    }
