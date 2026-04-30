"""Upsert trajectory documents into Postgres (shared shape with seed_trajectories)."""

from __future__ import annotations

import json
from datetime import date
from typing import Any, Optional

import asyncpg

from .pg_schema import career_trajectories_has_is_generated


def build_search_blob(row: dict[str, Any]) -> str:
    """Concatenate searchable text for ``search_tsv`` (same logic as seed_trajectories)."""
    parts: list[str] = [
        str(row.get("title") or ""),
        str(row.get("subtitle") or ""),
        str(row.get("embedding_text") or ""),
    ]
    parts.append(" ".join(str(x) for x in (row.get("search_keywords") or [])))
    parts.append(" ".join(str(x) for x in (row.get("tags") or [])))
    sr = row.get("start_role") or {}
    tr = row.get("target_role") or {}
    parts.append(str(sr.get("title") or ""))
    parts.extend(str(x) for x in (sr.get("alternate_titles") or []))
    for ks in sr.get("key_skills") or []:
        if isinstance(ks, dict) and ks.get("skill"):
            parts.append(str(ks["skill"]))
    parts.append(str(tr.get("title") or ""))
    parts.extend(str(x) for x in (tr.get("alternate_titles") or []))
    for ks in tr.get("key_skills") or []:
        if isinstance(ks, dict) and ks.get("skill"):
            parts.append(str(ks["skill"]))
    for st in row.get("stages") or []:
        if isinstance(st, dict):
            parts.extend(
                [
                    str(st.get("title") or ""),
                    str(st.get("objective") or ""),
                    str(st.get("role_during_stage") or ""),
                ]
            )
    return " ".join(p for p in parts if p)


def _parse_date(val: object) -> Optional[date]:
    if val is None or val == "":
        return None
    if isinstance(val, date):
        return val
    return date.fromisoformat(str(val))


def _scalar_text(val: Any, *, list_join: str = ", ") -> Optional[str]:
    """LLM JSON sometimes returns a list (e.g. multiple industries) — DB text columns need a string."""
    if val is None:
        return None
    if isinstance(val, str):
        s = val.strip()
        return s or None
    if isinstance(val, list):
        parts = [str(x).strip() for x in val if x is not None and str(x).strip()]
        return list_join.join(parts) if parts else None
    return str(val).strip() or None


def _text_array(val: Any) -> list[str]:
    """Normalize tags / search_keywords to text[]."""
    if val is None:
        return []
    if isinstance(val, list):
        return [str(x).strip() for x in val if x is not None and str(x).strip()]
    if isinstance(val, str) and val.strip():
        return [val.strip()]
    s = str(val).strip()
    return [s] if s else []


def _source_attribution_param(val: Any) -> Any:
    """Column may be text or text[] depending on schema — match seeded rows (usually list of strings)."""
    if val is None:
        return None
    if isinstance(val, list):
        return [str(x) for x in val if x is not None and str(x).strip()]
    if isinstance(val, str) and val.strip():
        return [val.strip()]
    return [str(val)]


UPSERT_SQL = """
INSERT INTO career_trajectories (
  trajectory_id, version, title, subtitle, created_date, last_updated,
  data_confidence_score, source_attribution, tags,
  industry, industry_sub_sector, function, function_specialization,
  transition_type, career_stage, difficulty,
  total_duration_months_min, total_duration_months_max,
  start_title, target_title, start_aliases, target_aliases,
  search_keywords, embedding_text, document, is_generated, search_tsv
) VALUES (
  $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
  $19, $20, $21::text[], $22::text[], $23::text[], $24, $25::jsonb, $26,
  to_tsvector('english', $27::text)
)
ON CONFLICT (trajectory_id) DO UPDATE SET
  version = EXCLUDED.version,
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  created_date = EXCLUDED.created_date,
  last_updated = EXCLUDED.last_updated,
  data_confidence_score = EXCLUDED.data_confidence_score,
  source_attribution = EXCLUDED.source_attribution,
  tags = EXCLUDED.tags,
  industry = EXCLUDED.industry,
  industry_sub_sector = EXCLUDED.industry_sub_sector,
  function = EXCLUDED.function,
  function_specialization = EXCLUDED.function_specialization,
  transition_type = EXCLUDED.transition_type,
  career_stage = EXCLUDED.career_stage,
  difficulty = EXCLUDED.difficulty,
  total_duration_months_min = EXCLUDED.total_duration_months_min,
  total_duration_months_max = EXCLUDED.total_duration_months_max,
  start_title = EXCLUDED.start_title,
  target_title = EXCLUDED.target_title,
  start_aliases = EXCLUDED.start_aliases,
  target_aliases = EXCLUDED.target_aliases,
  search_keywords = EXCLUDED.search_keywords,
  embedding_text = EXCLUDED.embedding_text,
  document = EXCLUDED.document,
  is_generated = EXCLUDED.is_generated,
  search_tsv = EXCLUDED.search_tsv
"""

# Same row shape as seed_trajectories / pre-004 schema (no ``is_generated`` column).
UPSERT_SQL_LEGACY = """
INSERT INTO career_trajectories (
  trajectory_id, version, title, subtitle, created_date, last_updated,
  data_confidence_score, source_attribution, tags,
  industry, industry_sub_sector, function, function_specialization,
  transition_type, career_stage, difficulty,
  total_duration_months_min, total_duration_months_max,
  start_title, target_title, start_aliases, target_aliases,
  search_keywords, embedding_text, document, search_tsv
) VALUES (
  $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
  $19, $20, $21::text[], $22::text[], $23::text[], $24, $25::jsonb,
  to_tsvector('english', $26::text)
)
ON CONFLICT (trajectory_id) DO UPDATE SET
  version = EXCLUDED.version,
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  created_date = EXCLUDED.created_date,
  last_updated = EXCLUDED.last_updated,
  data_confidence_score = EXCLUDED.data_confidence_score,
  source_attribution = EXCLUDED.source_attribution,
  tags = EXCLUDED.tags,
  industry = EXCLUDED.industry,
  industry_sub_sector = EXCLUDED.industry_sub_sector,
  function = EXCLUDED.function,
  function_specialization = EXCLUDED.function_specialization,
  transition_type = EXCLUDED.transition_type,
  career_stage = EXCLUDED.career_stage,
  difficulty = EXCLUDED.difficulty,
  total_duration_months_min = EXCLUDED.total_duration_months_min,
  total_duration_months_max = EXCLUDED.total_duration_months_max,
  start_title = EXCLUDED.start_title,
  target_title = EXCLUDED.target_title,
  start_aliases = EXCLUDED.start_aliases,
  target_aliases = EXCLUDED.target_aliases,
  search_keywords = EXCLUDED.search_keywords,
  embedding_text = EXCLUDED.embedding_text,
  document = EXCLUDED.document,
  search_tsv = EXCLUDED.search_tsv
"""


async def upsert_trajectory_document(
    conn: asyncpg.Connection,
    row: dict[str, Any],
    *,
    is_generated: bool,
) -> str:
    """Persist a catalog-shaped trajectory document; returns ``trajectory_id``."""
    tid = str(row["trajectory_id"])
    sr = row.get("start_role") or {}
    tr = row.get("target_role") or {}
    start_aliases = [str(x) for x in (sr.get("alternate_titles") or [])]
    target_aliases = [str(x) for x in (tr.get("alternate_titles") or [])]
    search_blob = build_search_blob(row)
    document_json = json.dumps(row, ensure_ascii=False, default=str)
    params = (
        tid,
        row.get("version"),
        row["title"],
        row.get("subtitle"),
        _parse_date(row.get("created_date")),
        _parse_date(row.get("last_updated")),
        row.get("data_confidence_score"),
        _source_attribution_param(row.get("source_attribution")),
        _text_array(row.get("tags")),
        _scalar_text(row.get("industry")),
        _scalar_text(row.get("industry_sub_sector")),
        _scalar_text(row.get("function")),
        _scalar_text(row.get("function_specialization")),
        _scalar_text(row.get("transition_type")),
        _scalar_text(row.get("career_stage")),
        _scalar_text(row.get("difficulty")),
        row.get("total_duration_months_min"),
        row.get("total_duration_months_max"),
        _scalar_text(sr.get("title")),
        _scalar_text(tr.get("title")),
        start_aliases,
        target_aliases,
        _text_array(row.get("search_keywords")),
        _scalar_text(row.get("embedding_text"), list_join=" "),
        document_json,
    )
    if await career_trajectories_has_is_generated(conn):
        await conn.execute(UPSERT_SQL, *params, is_generated, search_blob)
    else:
        await conn.execute(UPSERT_SQL_LEGACY, *params, search_blob)
    return tid
