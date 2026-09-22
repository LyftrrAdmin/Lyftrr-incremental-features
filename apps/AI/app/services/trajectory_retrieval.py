"""Lexical / sparse-style trajectory search in Postgres (not dense embedding ANN).

**Retrieval** uses FTS (``search_tsv`` + ``ts_rank_cd``), ILIKE, **pg_trgm** ``%`` word
similarity, then **rapidfuzz** (WRatio) on ``title``, start/target titles, alias arrays, and
``key_skills`` in ``document`` (``start_role`` / ``target_role``). This module does **not**
run dense ANN on ``embedding`` — use ``embedding_retrieval.fetch_nearest_trajectory_ids_by_embedding``.

``embedding_text`` is a RAG excerpt; it is not a query embedding.

**How ``search_tsv`` is populated**

Rows store ``search_tsv = to_tsvector('english', search_blob)``. The blob is built by
``trajectory_persist.build_search_blob`` (and the seed script imports that function).
Changing what is indexed requires editing ``build_search_blob`` only.

**See also**

- ``embedding_retrieval.py`` (same directory) — cosine distance ANN on ``embedding`` (HNSW + ``<=>``).
- ``../../docs/trajectory-lexical-retrieval.md`` — maintained overview (flow, settings, file map).
- ``query_normalize.py`` (same directory) — ``augment_query_for_retrieval`` (FTS + ILIKE hints).
- ``rag_execute.py`` (same directory) — ``run_rag_pipeline`` calls this module with
  ``include_embedding_text=True`` and applies ``trajectory_rag_min_rank``.
- ``../config.py`` — ``search_candidate_cap``, ``trajectory_rag_min_rank``.
- ``../../../../infra/sql/002_career_trajectories.sql`` — ``search_tsv`` / GIN DDL; ``005_*`` HNSW on ``embedding``.
"""

import json
import logging
import time
from collections.abc import Mapping
from typing import Any, Dict, List, Optional, Tuple

import asyncpg

from ..config import get_settings
from ..observability import emit_json, search_query_shape
from ..schemas import AlternateTitles, TrajectorySearchItem
from .fuzzy_rank import trajectory_fuzzy_best_score
from .pg_schema import career_trajectories_has_is_generated, career_trajectories_has_level_ids
from .query_normalize import augment_query_for_retrieval

log = logging.getLogger("app.trajectory_retrieval")


def _industry_ilike_pattern(industry: str) -> str:
    """Case-insensitive substring match for optional industry filter."""
    return f"%{industry.strip()}%"


def trajectory_item_from_row(
    r: Any,
    *,
    rank: float,
    has_is_generated_column: bool = True,
) -> TrajectorySearchItem:
    """Map a ``career_trajectories`` row to ``TrajectorySearchItem``."""
    merged = dict(_document_payload(r["document"]))
    if has_is_generated_column:
        merged["is_generated"] = bool(r.get("is_generated", False))
    else:
        merged["is_generated"] = bool(merged.get("is_generated", False))
    # asyncpg.Record.keys() returns a single-pass iterator, not a set/dict view.
    # Materialise it so each "in keys" membership test below is independent of
    # column order and doesn't consume the iterator for later checks.
    keys = set(r.keys())
    return TrajectorySearchItem(
        trajectory_id=r["trajectory_id"],
        title=r["title"],
        subtitle=r["subtitle"],
        start_title=r["start_title"],
        target_title=r["target_title"],
        start_level_id=(str(r["start_level_id"]) if "start_level_id" in keys and r["start_level_id"] else None),
        target_level_id=(str(r["target_level_id"]) if "target_level_id" in keys and r["target_level_id"] else None),
        alternate_titles=AlternateTitles(
            start=list(r["start_aliases"] or []),
            target=list(r["target_aliases"] or []),
        ),
        industry=r["industry"],
        function=r["function"],
        transition_type=r["transition_type"],
        career_stage=r["career_stage"],
        tags=list(r["tags"] or []),
        rank=float(rank),
        document=merged,
    )


def trajectory_item_from_document(doc: dict[str, Any], rank: float) -> TrajectorySearchItem:
    """Build a search item from a stored catalog document (e.g. after on-demand generation)."""
    sr = doc.get("start_role") or {}
    tr = doc.get("target_role") or {}
    return TrajectorySearchItem(
        trajectory_id=str(doc["trajectory_id"]),
        title=str(doc.get("title") or ""),
        subtitle=doc.get("subtitle"),
        start_title=sr.get("title"),
        target_title=tr.get("title"),
        alternate_titles=AlternateTitles(
            start=list(sr.get("alternate_titles") or []),
            target=list(tr.get("alternate_titles") or []),
        ),
        industry=doc.get("industry"),
        function=doc.get("function"),
        transition_type=doc.get("transition_type"),
        career_stage=doc.get("career_stage"),
        tags=list(doc.get("tags") or []),
        rank=float(rank),
        document=doc,
    )


def _document_payload(raw: Any) -> dict[str, Any]:
    """Normalize JSONB / asyncpg values to a plain dict (handles str/bytes JSON, Mapping, dict)."""
    if raw is None:
        return {}
    if isinstance(raw, dict):
        return dict(raw)
    if isinstance(raw, Mapping):
        return dict(raw)
    if isinstance(raw, (bytes, bytearray)):
        parsed = json.loads(raw.decode())
        return dict(parsed) if isinstance(parsed, dict) else {}
    if isinstance(raw, str):
        # JSON text or mis-typed column — dict(raw) would iterate characters and crash
        parsed = json.loads(raw)
        return dict(parsed) if isinstance(parsed, dict) else {}
    return {}


async def fetch_trajectories_by_ids(
    conn: asyncpg.Connection,
    trajectory_ids: List[str],
    *,
    rank: float = 100.0,
) -> Dict[str, TrajectorySearchItem]:
    """
    Load trajectories by id. ``rank`` is nominal for direct lookups (not fuzzy retrieval).
    Missing ids are omitted from the returned map.
    """
    t0 = time.perf_counter()
    cleaned = [tid.strip() for tid in trajectory_ids if tid and tid.strip()]
    if not cleaned:
        emit_json(
            log,
            logging.INFO,
            "trajectory.batch_load",
            requested_count=len(trajectory_ids or []),
            found_count=0,
            duration_ms=round((time.perf_counter() - t0) * 1000, 2),
        )
        return {}
    has_ig = await career_trajectories_has_is_generated(conn)
    gen_sel = ", COALESCE(is_generated, false) AS is_generated" if has_ig else ""
    has_lvl = await career_trajectories_has_level_ids(conn)
    lvl_sel = ", start_level_id, target_level_id" if has_lvl else ""
    rows = await conn.fetch(
        f"""
        SELECT trajectory_id, title, subtitle, start_title, target_title,
               start_aliases, target_aliases,
               industry, function, transition_type, career_stage, tags,
               document
               {gen_sel}
               {lvl_sel}
        FROM career_trajectories
        WHERE trajectory_id = ANY($1::text[])
        """,
        cleaned,
    )
    out: Dict[str, TrajectorySearchItem] = {}
    for r in rows:
        tid = r["trajectory_id"]
        out[str(tid)] = trajectory_item_from_row(
            r, rank=rank, has_is_generated_column=has_ig
        )
    emit_json(
        log,
        logging.INFO,
        "trajectory.batch_load",
        requested_count=len(cleaned),
        found_count=len(out),
        duration_ms=round((time.perf_counter() - t0) * 1000, 2),
    )
    return out


async def fetch_generated_by_rag_fingerprint(
    conn: asyncpg.Connection,
    fingerprint: str,
) -> Optional[Tuple[TrajectorySearchItem, List[str]]]:
    """
    Reuse an on-demand generated row when /trajectories/rag is called again with the same
    normalized question (avoids duplicate traj_gen_* inserts and a second structure LLM call).
    """
    if not fingerprint:
        return None
    t0 = time.perf_counter()
    has_ig = await career_trajectories_has_is_generated(conn)
    gen_sel = ", COALESCE(is_generated, false) AS is_generated" if has_ig else ""
    has_lvl = await career_trajectories_has_level_ids(conn)
    lvl_sel = ", start_level_id, target_level_id" if has_lvl else ""
    row = await conn.fetchrow(
        f"""
        SELECT trajectory_id, title, subtitle, start_title, target_title,
               start_aliases, target_aliases,
               industry, function, transition_type, career_stage, tags,
               document,
               embedding_text,
               0.0::float AS rank
               {gen_sel}
               {lvl_sel}
        FROM career_trajectories
        WHERE (document->>'rag_query_fingerprint') = $1
        ORDER BY last_updated DESC NULLS LAST, trajectory_id DESC
        LIMIT 1
        """,
        fingerprint,
    )
    if row is None:
        emit_json(
            log,
            logging.INFO,
            "trajectory.fingerprint_lookup",
            hit=False,
            fingerprint_len=len(fingerprint),
            duration_ms=round((time.perf_counter() - t0) * 1000, 2),
        )
        return None
    item = trajectory_item_from_row(
        row, rank=0.0, has_is_generated_column=has_ig
    )
    raw = row.get("embedding_text")
    et = (str(raw).strip() if raw is not None else "") or ""
    title = row["title"] or ""
    subt = row["subtitle"] or ""
    chunk = et if et else f"{title}. {subt}".strip()
    tid = str(row["trajectory_id"])
    chunks = [f"[{tid}] {chunk}"]
    emit_json(
        log,
        logging.INFO,
        "trajectory.fingerprint_lookup",
        hit=True,
        fingerprint_len=len(fingerprint),
        trajectory_id=tid,
        duration_ms=round((time.perf_counter() - t0) * 1000, 2),
    )
    return item, chunks


async def fetch_generated_by_profile_fingerprint(
    conn: asyncpg.Connection,
    fingerprint: str,
) -> Optional[Tuple[TrajectorySearchItem, List[str]]]:
    """Reuse BFF-generated row for the same profile + movement fingerprint."""
    if not fingerprint:
        return None
    t0 = time.perf_counter()
    has_ig = await career_trajectories_has_is_generated(conn)
    gen_sel = ", COALESCE(is_generated, false) AS is_generated" if has_ig else ""
    has_lvl = await career_trajectories_has_level_ids(conn)
    lvl_sel = ", start_level_id, target_level_id" if has_lvl else ""
    row = await conn.fetchrow(
        f"""
        SELECT trajectory_id, title, subtitle, start_title, target_title,
               start_aliases, target_aliases,
               industry, function, transition_type, career_stage, tags,
               document,
               embedding_text,
               0.0::float AS rank
               {gen_sel}
               {lvl_sel}
        FROM career_trajectories
        WHERE (document->>'profile_fingerprint') = $1
        ORDER BY last_updated DESC NULLS LAST, trajectory_id DESC
        LIMIT 1
        """,
        fingerprint,
    )
    if row is None:
        emit_json(
            log,
            logging.INFO,
            "trajectory.profile_fingerprint_lookup",
            hit=False,
            fingerprint_len=len(fingerprint),
            duration_ms=round((time.perf_counter() - t0) * 1000, 2),
        )
        return None
    item = trajectory_item_from_row(row, rank=0.0, has_is_generated_column=has_ig)
    raw = row.get("embedding_text")
    et = (str(raw).strip() if raw is not None else "") or ""
    title = row["title"] or ""
    subt = row["subtitle"] or ""
    chunk = et if et else f"{title}. {subt}".strip()
    tid = str(row["trajectory_id"])
    chunks = [f"[{tid}] {chunk}"]
    emit_json(
        log,
        logging.INFO,
        "trajectory.profile_fingerprint_lookup",
        hit=True,
        fingerprint_len=len(fingerprint),
        trajectory_id=tid,
        duration_ms=round((time.perf_counter() - t0) * 1000, 2),
    )
    return item, chunks


def _merge_like_patterns(
    base_patterns: List[str],
    extra_like_patterns: Optional[List[str]] = None,
) -> List[str]:
    seen: set[str] = set()
    merged: List[str] = []
    for pat in list(base_patterns) + list(extra_like_patterns or []):
        if not pat or not str(pat).strip():
            continue
        if pat in seen:
            continue
        seen.add(pat)
        merged.append(pat)
    return merged


async def fetch_trajectory_search(
    conn: asyncpg.Connection,
    *,
    q: Optional[str],
    industry: Optional[str],
    transition_type: Optional[str],
    career_stage: Optional[str],
    tags: Optional[List[str]],
    limit: int,
    include_embedding_text: bool,
    extra_like_patterns: Optional[List[str]] = None,
) -> Tuple[str, List[TrajectorySearchItem], List[str]]:
    """
    Returns (trimmed_query, items, context_chunks).
    context_chunks align with items when include_embedding_text is True (else empty strings).
    """
    t0 = time.perf_counter()
    q_trim = (q or "").strip()
    emb_col = ", embedding_text" if include_embedding_text else ""
    has_ig = await career_trajectories_has_is_generated(conn)
    gen_sel = ", COALESCE(is_generated, false) AS is_generated" if has_ig else ""
    has_lvl = await career_trajectories_has_level_ids(conn)
    lvl_sel = ", start_level_id, target_level_id" if has_lvl else ""
    fuzzy_rank_by_id: dict[str, int] = {}
    doc_by_id: dict[str, dict[str, Any]] = {}

    if q_trim:
        fts_query, like_patterns = augment_query_for_retrieval(q_trim)
        like_patterns = _merge_like_patterns(like_patterns, extra_like_patterns)
        rank_fts = "ts_rank_cd(search_tsv, websearch_to_tsquery('english', $1))"
        sql = f"""
                SELECT trajectory_id, title, subtitle, start_title, target_title,
                       start_aliases, target_aliases,
                       industry, function, transition_type, career_stage, tags,
                       document,
                       {rank_fts} AS rank{emb_col}
                       {gen_sel}
                       {lvl_sel}
                FROM career_trajectories
                WHERE (
                  search_tsv @@ websearch_to_tsquery('english', $1)
                  OR start_title ILIKE ANY($2::text[])
                  OR target_title ILIKE ANY($2::text[])
                  OR EXISTS (
                    SELECT 1 FROM unnest(COALESCE(start_aliases, ARRAY[]::text[])) a
                    WHERE a ILIKE ANY($2::text[])
                  )
                  OR EXISTS (
                    SELECT 1 FROM unnest(COALESCE(target_aliases, ARRAY[]::text[])) b
                    WHERE b ILIKE ANY($2::text[])
                  )
                  OR title % $3
                  OR COALESCE(start_title, '') % $3
                  OR COALESCE(target_title, '') % $3
                  OR EXISTS (
                    SELECT 1 FROM unnest(
                      COALESCE(start_aliases, ARRAY[]::text[])
                      || COALESCE(target_aliases, ARRAY[]::text[])
                    ) u WHERE u % $3
                  )
                )
            """
        cap = get_settings().search_candidate_cap
        # SQL fan-out is the main cost; cap keeps fuzzy rerank CPU bounded.
        candidate_limit = min(cap, max(limit + 16, limit * 5))
        base_params: List[Any] = [fts_query, like_patterns, q_trim]
        extra_idx = 4
        extras: List[str] = []
        if industry:
            extras.append(f"AND industry ILIKE ${extra_idx}")
            base_params.append(_industry_ilike_pattern(industry))
            extra_idx += 1
        if transition_type:
            extras.append(f"AND transition_type = ${extra_idx}")
            base_params.append(transition_type)
            extra_idx += 1
        if career_stage:
            extras.append(f"AND career_stage = ${extra_idx}")
            base_params.append(career_stage)
            extra_idx += 1
        if tags:
            extras.append(f"AND tags && ${extra_idx}::text[]")
            base_params.append(tags)
            extra_idx += 1
        sql += " ".join(extras)
        sql += f" ORDER BY rank DESC, title ASC LIMIT ${extra_idx}"
        base_params.append(candidate_limit)
        rows = await conn.fetch(sql, *base_params)

        doc_rows: List[tuple[float, int, Any, dict[str, Any]]] = []
        for r in rows:
            doc = _document_payload(r["document"])
            fz = trajectory_fuzzy_best_score(
                q_trim,
                title=r["title"],
                start_title=r["start_title"],
                target_title=r["target_title"],
                start_aliases=list(r["start_aliases"] or []),
                target_aliases=list(r["target_aliases"] or []),
                document=doc,
            )
            rk = float(r["rank"] or 0.0)
            doc_rows.append((rk, fz, r, doc))
        doc_rows.sort(
            key=lambda t: (-t[1], -t[0], (t[2]["title"] or ""))
        )
        ranked = doc_rows[:limit]
        rows = [t[2] for t in ranked]
        fuzzy_rank_by_id = {t[2]["trajectory_id"]: t[1] for t in ranked}
        doc_by_id = {t[2]["trajectory_id"]: t[3] for t in ranked}
    else:
        extras = []
        bp: List[Any] = []
        n = 1
        if industry:
            extras.append(f"AND industry ILIKE ${n}")
            bp.append(_industry_ilike_pattern(industry))
            n += 1
        if transition_type:
            extras.append(f"AND transition_type = ${n}")
            bp.append(transition_type)
            n += 1
        if career_stage:
            extras.append(f"AND career_stage = ${n}")
            bp.append(career_stage)
            n += 1
        if tags:
            extras.append(f"AND tags && ${n}::text[]")
            bp.append(tags)
            n += 1
        sql = f"""
                SELECT trajectory_id, title, subtitle, start_title, target_title,
                       start_aliases, target_aliases,
                       industry, function, transition_type, career_stage, tags,
                       document,
                       0.0::float AS rank{emb_col}
                       {gen_sel}
                       {lvl_sel}
                FROM career_trajectories
                WHERE TRUE
            """ + " ".join(
            extras
        ) + f" ORDER BY title ASC LIMIT ${n}"
        bp.append(limit)
        rows = await conn.fetch(sql, *bp)

    items: List[TrajectorySearchItem] = []
    chunks: List[str] = []
    for r in rows:
        # asyncpg.Record.keys() returns a single-pass iterator, not a set/dict view.
        # Materialise it so each "in keys" membership test below is independent of
        # column order and doesn't consume the iterator for later checks.
        keys = set(r.keys())
        rk_sql = float(r["rank"] or 0.0)
        fz = fuzzy_rank_by_id.get(r["trajectory_id"])
        if fz is not None:
            # Fuzzy score 0–100 dominates; preserve tiny FTS ordering from SQL as a tie-break.
            combined_rank = float(fz) + rk_sql * 1e-9
        else:
            combined_rank = rk_sql
        merged = dict(
            doc_by_id.get(r["trajectory_id"])
            or _document_payload(r["document"])
        )
        merged["is_generated"] = (
            bool(r.get("is_generated", False))
            if has_ig
            else bool(merged.get("is_generated", False))
        )
        items.append(
            TrajectorySearchItem(
                trajectory_id=r["trajectory_id"],
                title=r["title"],
                subtitle=r["subtitle"],
                start_title=r["start_title"],
                target_title=r["target_title"],
                start_level_id=(str(r["start_level_id"]) if "start_level_id" in keys and r["start_level_id"] else None),
                target_level_id=(str(r["target_level_id"]) if "target_level_id" in keys and r["target_level_id"] else None),
                alternate_titles=AlternateTitles(
                    start=list(r["start_aliases"] or []),
                    target=list(r["target_aliases"] or []),
                ),
                industry=r["industry"],
                function=r["function"],
                transition_type=r["transition_type"],
                career_stage=r["career_stage"],
                tags=list(r["tags"] or []),
                rank=combined_rank,
                document=merged,
            )
        )
        if include_embedding_text:
            raw = r.get("embedding_text")
            et = (str(raw).strip() if raw is not None else "") or ""
            title = r["title"] or ""
            subt = r["subtitle"] or ""
            chunk = et if et else f"{title}. {subt}".strip()
            chunks.append(f"[{r['trajectory_id']}] {chunk}")

    cap = get_settings().search_candidate_cap
    emit_json(
        log,
        logging.INFO,
        "trajectory.sparse_search",
        duration_ms=round((time.perf_counter() - t0) * 1000, 2),
        result_count=len(items),
        include_embedding_text=include_embedding_text,
        candidate_cap=cap if q_trim else None,
        **search_query_shape(
            q_trimmed=q_trim,
            limit=limit,
            industry=industry,
            transition_type=transition_type,
            career_stage=career_stage,
            tags=tags,
        ),
    )

    return q_trim, items, chunks
