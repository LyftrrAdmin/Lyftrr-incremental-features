"""Upsert trajectory documents into Postgres (shared shape with seed_trajectories).

**Indexing:** ``build_search_blob`` is the single implementation of “what text is
full-text indexed” for a catalog row. It feeds ``to_tsvector('english', …)`` on
upsert (see ``UPSERT_SQL``). On each upsert we also embed ``embedding_text`` (fallback:
search blob / title) into ``embedding`` for pgvector ANN — see ``embedding_vector`` and
``embedding_retrieval``.

**See also**

- ``../../docs/trajectory-lexical-retrieval.md`` — end-to-end lexical retrieval map and DDL pointers.
- ``trajectory_retrieval.py`` (same directory) — sparse / lexical retrieval and rerank.
- ``embedding_retrieval.py`` (same directory) — cosine distance (``<=>``) over ``embedding``.
- ``../../scripts/seed_trajectories.py`` — bulk load; imports ``build_search_blob`` here.
- ``../../../../infra/sql/002_career_trajectories.sql`` — table DDL; ``../../../../infra/sql/005_career_trajectories_embedding_hnsw.sql`` — HNSW + ``vector`` width.
"""

from __future__ import annotations

import json
import logging
from datetime import date
from typing import Any, Optional

import asyncpg

from ..config import get_settings
from ..llm.factory import get_embedding_provider
from .embedding_vector import (
    assert_embedding_width,
    format_vector_param,
    text_for_trajectory_embedding,
)
from .pg_schema import (
    career_trajectories_has_is_generated,
    career_trajectories_has_level_ids,
    career_trajectories_has_sparse_embedding,
)
from .taxonomy.loader import aliases_for_level, lookup_level

log = logging.getLogger("app.trajectory_persist")


def build_search_blob(row: dict[str, Any]) -> str:
    """Concatenate searchable text for ``search_tsv`` (canonical source for seed + API upsert).

    Keep this in sync with retrieval expectations in ``trajectory_retrieval.py`` and
    query expansion in ``query_normalize.augment_query_for_retrieval``.
    """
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
    start_lid = row.get("start_level_id")
    target_lid = row.get("target_level_id")
    if start_lid:
        from .taxonomy.loader import get_level_by_id as _get_level

        lv = _get_level(str(start_lid))
        if lv:
            parts.append(lv.canonical_title)
            parts.extend(lv.aliases)
    if target_lid:
        from .taxonomy.loader import get_level_by_id as _get_level

        lv = _get_level(str(target_lid))
        if lv:
            parts.append(lv.canonical_title)
            parts.extend(lv.aliases)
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


UPSERT_SQL_WITH_LEVELS = """
INSERT INTO career_trajectories (
  trajectory_id, version, title, subtitle, created_date, last_updated,
  data_confidence_score, source_attribution, tags,
  industry, industry_sub_sector, function, function_specialization,
  transition_type, career_stage, difficulty,
  total_duration_months_min, total_duration_months_max,
  start_title, target_title, start_aliases, target_aliases,
  start_level_id, target_level_id,
  search_keywords, embedding_text, document, is_generated, embedding, search_tsv
) VALUES (
  $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
  $19, $20, $21::text[], $22::text[], $23, $24, $25::text[], $26, $27::jsonb, $28, $29::vector,
  to_tsvector('english', $30::text)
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
  start_level_id = EXCLUDED.start_level_id,
  target_level_id = EXCLUDED.target_level_id,
  search_keywords = EXCLUDED.search_keywords,
  embedding_text = EXCLUDED.embedding_text,
  document = EXCLUDED.document,
  is_generated = EXCLUDED.is_generated,
  embedding = EXCLUDED.embedding,
  search_tsv = EXCLUDED.search_tsv
"""

UPSERT_SQL_WITH_LEVELS_AND_SPARSE = """
INSERT INTO career_trajectories (
  trajectory_id, version, title, subtitle, created_date, last_updated,
  data_confidence_score, source_attribution, tags,
  industry, industry_sub_sector, function, function_specialization,
  transition_type, career_stage, difficulty,
  total_duration_months_min, total_duration_months_max,
  start_title, target_title, start_aliases, target_aliases,
  start_level_id, target_level_id,
  search_keywords, embedding_text, document, is_generated, embedding, sparse_embedding, search_tsv
) VALUES (
  $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
  $19, $20, $21::text[], $22::text[], $23, $24, $25::text[], $26, $27::jsonb, $28, $29::vector, $30::sparsevec,
  to_tsvector('english', $31::text)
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
  start_level_id = EXCLUDED.start_level_id,
  target_level_id = EXCLUDED.target_level_id,
  search_keywords = EXCLUDED.search_keywords,
  embedding_text = EXCLUDED.embedding_text,
  document = EXCLUDED.document,
  is_generated = EXCLUDED.is_generated,
  embedding = EXCLUDED.embedding,
  sparse_embedding = EXCLUDED.sparse_embedding,
  search_tsv = EXCLUDED.search_tsv
"""


def _merge_alias_lists(*groups: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for g in groups:
        for a in g:
            t = str(a).strip()
            if t and t not in seen:
                seen.add(t)
                out.append(t)
    return out


def _resolve_level_ids(row: dict[str, Any]) -> tuple[str | None, str | None]:
    start_lid = row.get("start_level_id")
    target_lid = row.get("target_level_id")
    sr = row.get("start_role") or {}
    tr = row.get("target_role") or {}
    if not start_lid and sr.get("title"):
        hit = lookup_level(str(sr["title"]))
        if hit:
            start_lid = hit.level_id
    if not target_lid and tr.get("title"):
        hit = lookup_level(str(tr["title"]))
        if hit:
            target_lid = hit.level_id
    if start_lid:
        row["start_level_id"] = str(start_lid)
    if target_lid:
        row["target_level_id"] = str(target_lid)
    return (
        str(start_lid) if start_lid else None,
        str(target_lid) if target_lid else None,
    )


async def _sanitize_level_ids_for_fk(
    conn: asyncpg.Connection,
    row: dict[str, Any],
) -> tuple[str | None, str | None]:
    """Drop level ids that are not present in role_levels (FK-safe upsert)."""

    async def _exists(level_id: str | None) -> bool:
        if not level_id:
            return False
        found = await conn.fetchval(
            "SELECT 1 FROM role_levels WHERE level_id = $1",
            str(level_id),
        )
        return found is not None

    start_lid = row.get("start_level_id")
    target_lid = row.get("target_level_id")
    if start_lid and not await _exists(str(start_lid)):
        log.warning(
            "trajectory_persist.dropping_invalid_start_level_id level_id=%s",
            start_lid,
        )
        row.pop("start_level_id", None)
        start_lid = None
    if target_lid and not await _exists(str(target_lid)):
        log.warning(
            "trajectory_persist.dropping_invalid_target_level_id level_id=%s",
            target_lid,
        )
        row.pop("target_level_id", None)
        target_lid = None
    return (
        str(start_lid) if start_lid else None,
        str(target_lid) if target_lid else None,
    )


UPSERT_SQL = """
INSERT INTO career_trajectories (
  trajectory_id, version, title, subtitle, created_date, last_updated,
  data_confidence_score, source_attribution, tags,
  industry, industry_sub_sector, function, function_specialization,
  transition_type, career_stage, difficulty,
  total_duration_months_min, total_duration_months_max,
  start_title, target_title, start_aliases, target_aliases,
  search_keywords, embedding_text, document, is_generated, embedding, search_tsv
) VALUES (
  $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
  $19, $20, $21::text[], $22::text[], $23::text[], $24, $25::jsonb, $26, $27::vector,
  to_tsvector('english', $28::text)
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
  embedding = EXCLUDED.embedding,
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
  search_keywords, embedding_text, document, embedding, search_tsv
) VALUES (
  $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
  $19, $20, $21::text[], $22::text[], $23::text[], $24, $25::jsonb, $26::vector,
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
  embedding = EXCLUDED.embedding,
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
    start_lid, target_lid = _resolve_level_ids(row)
    start_lid, target_lid = await _sanitize_level_ids_for_fk(conn, row)
    start_lv = lookup_level(str(sr.get("title") or "")) if sr.get("title") else None
    target_lv = lookup_level(str(tr.get("title") or "")) if tr.get("title") else None
    if start_lid and start_lv is None:
        from .taxonomy.loader import get_level_by_id

        start_lv = get_level_by_id(start_lid)
    if target_lid and target_lv is None:
        from .taxonomy.loader import get_level_by_id

        target_lv = get_level_by_id(target_lid)
    start_aliases = _merge_alias_lists(
        [str(x) for x in (sr.get("alternate_titles") or [])],
        aliases_for_level(start_lv),
    )
    target_aliases = _merge_alias_lists(
        [str(x) for x in (tr.get("alternate_titles") or [])],
        aliases_for_level(target_lv),
    )
    search_blob = build_search_blob(row)
    document_json = json.dumps(row, ensure_ascii=False, default=str)
    base_params = (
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
    )
    etext = text_for_trajectory_embedding(row, search_blob=search_blob)
    prov = get_embedding_provider()
    emb_list = await prov.embed([etext if etext.strip() else " "])
    assert_embedding_width(emb_list[0])
    vec_lit = format_vector_param(emb_list[0])

    settings = get_settings()
    sparse_lit: str | None = None
    if settings.splade_enabled and await career_trajectories_has_sparse_embedding(conn):
        from .splade_embed import encode_document_sparse, format_sparsevec_literal

        sparse_lit = format_sparsevec_literal(encode_document_sparse(search_blob))

    has_levels = await career_trajectories_has_level_ids(conn)
    has_ig = await career_trajectories_has_is_generated(conn)
    has_sparse = sparse_lit is not None

    if has_levels and has_ig and has_sparse:
        await conn.execute(
            UPSERT_SQL_WITH_LEVELS_AND_SPARSE,
            *base_params,
            start_lid,
            target_lid,
            _text_array(row.get("search_keywords")),
            _scalar_text(row.get("embedding_text"), list_join=" "),
            document_json,
            is_generated,
            vec_lit,
            sparse_lit,
            search_blob,
        )
    elif has_levels and has_ig:
        await conn.execute(
            UPSERT_SQL_WITH_LEVELS,
            *base_params,
            start_lid,
            target_lid,
            _text_array(row.get("search_keywords")),
            _scalar_text(row.get("embedding_text"), list_join=" "),
            document_json,
            is_generated,
            vec_lit,
            search_blob,
        )
    elif has_ig:
        await conn.execute(
            UPSERT_SQL,
            *base_params,
            _text_array(row.get("search_keywords")),
            _scalar_text(row.get("embedding_text"), list_join=" "),
            document_json,
            is_generated,
            vec_lit,
            search_blob,
        )
    else:
        await conn.execute(
            UPSERT_SQL_LEGACY,
            *base_params,
            _text_array(row.get("search_keywords")),
            _scalar_text(row.get("embedding_text"), list_join=" "),
            document_json,
            vec_lit,
            search_blob,
        )
    return tid
