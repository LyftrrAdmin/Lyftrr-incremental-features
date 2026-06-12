"""Structured errors for internal trajectory services."""

from __future__ import annotations

from typing import Any, Dict

from fastapi import HTTPException

from ..internal_trajectory_schemas import StructuredServiceError


def structured_http_error(
    *,
    status_code: int,
    error_code: str,
    message: str,
    retryable: bool,
) -> HTTPException:
    detail: Dict[str, Any] = StructuredServiceError(
        errorCode=error_code,
        retryable=retryable,
        message=message,
    ).model_dump(by_alias=True)
    return HTTPException(status_code=status_code, detail=detail)
