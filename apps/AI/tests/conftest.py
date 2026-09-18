"""Shared fixtures for AI service unit tests."""

from __future__ import annotations

from typing import Any, List, Optional, Tuple

import pytest

from app.schemas import AlternateTitles, TrajectorySearchItem
from app.services.bff_trajectory_catalog import ProfileFields


def make_profile(
    *,
    current_role: str = "",
    target_role: str = "",
    industry: str = "",
    skills: Tuple[str, ...] = (),
    resolved_current_level_id: Optional[str] = None,
    resolved_target_level_id: Optional[str] = None,
) -> ProfileFields:
    return ProfileFields(
        current_role=current_role,
        target_role=target_role,
        industry=industry,
        skills=skills,
        resolved_current_level_id=resolved_current_level_id,
        resolved_target_level_id=resolved_target_level_id,
    )


def make_trajectory_item(
    *,
    trajectory_id: str,
    title: str,
    start_title: Optional[str] = None,
    target_title: Optional[str] = None,
    start_aliases: Optional[List[str]] = None,
    target_aliases: Optional[List[str]] = None,
    industry: Optional[str] = "Information Technology",
    rank: float = 50.0,
    start_level_id: Optional[str] = None,
    target_level_id: Optional[str] = None,
    document: Optional[dict[str, Any]] = None,
) -> TrajectorySearchItem:
    doc = dict(document or {})
    doc.setdefault("trajectory_id", trajectory_id)
    return TrajectorySearchItem(
        trajectory_id=trajectory_id,
        title=title,
        subtitle=doc.get("subtitle"),
        start_title=start_title,
        target_title=target_title,
        start_level_id=start_level_id,
        target_level_id=target_level_id,
        alternate_titles=AlternateTitles(
            start=list(start_aliases or []),
            target=list(target_aliases or []),
        ),
        industry=industry,
        function=doc.get("function"),
        transition_type=doc.get("transition_type"),
        career_stage=doc.get("career_stage"),
        tags=list(doc.get("tags") or []),
        rank=rank,
        document=doc,
    )


class FakeAsyncConn:
    """Minimal asyncpg connection stub that records SQL and params."""

    def __init__(self, rows: Optional[List[Any]] = None) -> None:
        self.queries: List[Tuple[str, Tuple[Any, ...]]] = []
        self._rows = rows or []

    async def fetch(self, sql: str, *args: Any) -> List[Any]:
        self.queries.append((sql, args))
        return self._rows

    async def fetchrow(self, sql: str, *args: Any) -> Any:
        self.queries.append((sql, args))
        return None

    async def fetchval(self, sql: str, *args: Any) -> Any:
        self.queries.append((sql, args))
        return None


class FakePool:
    def __init__(self, conn: FakeAsyncConn) -> None:
        self._conn = conn

    def acquire(self) -> "FakePoolContext":
        return FakePoolContext(self._conn)


class FakePoolContext:
    def __init__(self, conn: FakeAsyncConn) -> None:
        self._conn = conn

    async def __aenter__(self) -> FakeAsyncConn:
        return self._conn

    async def __aexit__(self, *args: Any) -> None:
        return None


@pytest.fixture(autouse=True)
def load_taxonomy_for_tests() -> None:
    from app.services.skills.loader import load_skills_from_json
    from app.services.taxonomy.loader import load_taxonomy_from_json

    load_taxonomy_from_json()
    load_skills_from_json()


@pytest.fixture
def fake_conn() -> FakeAsyncConn:
    return FakeAsyncConn()
