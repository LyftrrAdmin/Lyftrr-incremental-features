"""HTTP request/response logging with UTC timestamps and request bodies."""

from __future__ import annotations

import json
import logging
import time
from datetime import datetime, timezone
from typing import Callable

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from ..config import get_settings

logger = logging.getLogger("app.request")

_HEADER_REDACT_KEYS = frozenset(
    k.lower()
    for k in (
        "authorization",
        "cookie",
        "x-api-key",
        "x-auth-token",
        "proxy-authorization",
    )
)


def _utc_iso_ms() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _safe_headers(headers: dict[str, str]) -> dict[str, str]:
    out: dict[str, str] = {}
    for key, value in headers.items():
        lk = key.lower()
        if lk in _HEADER_REDACT_KEYS:
            out[key] = "[REDACTED]"
        else:
            out[key] = value
    return out


def _format_body_for_log(raw: bytes, max_chars: int) -> str:
    if not raw:
        return ""
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        return f"<binary {len(raw)} bytes>"
    text = text.strip()
    if len(text) > max_chars:
        return text[:max_chars] + f"... <truncated, total_bytes={len(raw)}>"
    try:
        parsed = json.loads(text)
        return json.dumps(parsed, separators=(",", ":"), ensure_ascii=False)
    except json.JSONDecodeError:
        return text


class RequestLoggingMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        if request.scope["type"] != "http":
            return await call_next(request)

        settings = get_settings()
        skip_raw = (getattr(settings, "request_log_skip_paths", None) or "").strip()
        skip_paths = frozenset(
            p.strip() for p in skip_raw.split(",") if p.strip()
        )
        max_chars = int(
            getattr(settings, "request_log_max_body_chars", None) or 65536
        )

        path = request.url.path
        skip_body = path in skip_paths or path.startswith(
            ("/docs", "/redoc", "/openapi.json")
        )

        ts_in = _utc_iso_ms()
        client = request.client.host if request.client else None
        query = str(request.query_params) if request.query_params else ""

        hdrs = _safe_headers({k: v for k, v in request.headers.items()})
        correlation_id = getattr(request.state, "correlation_id", None) or "-"

        body_bytes = b""
        if request.method in ("POST", "PUT", "PATCH", "DELETE"):
            body_bytes = await request.body()

            async def receive():
                return {
                    "type": "http.request",
                    "body": body_bytes,
                    "more_body": False,
                }

            request = Request(request.scope, receive)

        if skip_body:
            body_log = "-"
        else:
            body_log = _format_body_for_log(body_bytes, max_chars) or "-"

        logger.info(
            "request_in ts=%s correlation_id=%s method=%s path=%s query=%s client=%s "
            "headers=%s body=%s",
            ts_in,
            correlation_id,
            request.method,
            path,
            query or "-",
            client or "-",
            hdrs,
            body_log,
        )

        t0 = time.perf_counter()
        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - t0) * 1000
        ts_out = _utc_iso_ms()

        logger.info(
            "request_out ts=%s correlation_id=%s method=%s path=%s status=%s elapsed_ms=%.2f",
            ts_out,
            getattr(request.state, "correlation_id", None) or "-",
            request.method,
            path,
            response.status_code,
            elapsed_ms,
        )
        return response
