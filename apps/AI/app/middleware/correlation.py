"""Attach sanitized correlation / request id to each request and response."""

from __future__ import annotations

from collections.abc import Callable
from typing import Awaitable

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from ..observability import correlation_id_from_headers, correlation_id_var

_CORR_HEADER_NAMES = ("x-request-id", "x-correlation-id")


class CorrelationContextMiddleware(BaseHTTPMiddleware):
    async def dispatch(
        self,
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        if request.scope["type"] != "http":
            return await call_next(request)

        cid = correlation_id_from_headers(request.headers)
        request.state.correlation_id = cid
        token = correlation_id_var.set(cid)
        try:
            response = await call_next(request)
            # Echo the same id for downstream clients and log alignment.
            for name in _CORR_HEADER_NAMES:
                if name not in response.headers:
                    response.headers[name] = cid
            return response
        finally:
            correlation_id_var.reset(token)
