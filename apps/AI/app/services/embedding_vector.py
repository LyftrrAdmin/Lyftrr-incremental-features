"""Helpers for pgvector columns (literal format + length checks)."""

from __future__ import annotations

from typing import Any

from ..config import Settings, effective_embedding_dimension


def format_vector_param(vec: list[float]) -> str:
    """Literal accepted by Postgres ``::vector`` (asyncpg passes as text)."""
    return "[" + ",".join(f"{float(v):.8g}" for v in vec) + "]"


def assert_embedding_width(vec: list[float], settings: Settings | None = None) -> None:
    expected = effective_embedding_dimension(settings)
    if len(vec) != expected:
        raise ValueError(
            f"embedding length {len(vec)} does not match configured width {expected}"
        )


def text_for_trajectory_embedding(row: dict[str, Any], *, search_blob: str) -> str:
    """Prefer ``embedding_text``; fall back to search blob / title (never empty)."""
    et = row.get("embedding_text")
    if et is not None and str(et).strip():
        return str(et).strip()
    if search_blob.strip():
        return search_blob.strip()
    title = row.get("title")
    if title is not None and str(title).strip():
        return str(title).strip()
    return " "
