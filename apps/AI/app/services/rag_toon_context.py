"""RAG retrieval context as TOON (Token-Oriented Object Notation) + token metrics."""

from __future__ import annotations

import json
import logging
from typing import Any, List, Literal, Optional, Tuple

from toon_format import encode, estimate_savings

from ..schemas import RAGContextTokenStats, TrajectorySearchItem


def _slim_trajectory_row(item: TrajectorySearchItem, excerpt: str) -> dict[str, Any]:
    """RAG prompt payload without full `document` — excerpt carries stage detail."""
    return {
        "trajectory_id": item.trajectory_id,
        "title": item.title,
        "subtitle": item.subtitle,
        "start_title": item.start_title,
        "target_title": item.target_title,
        "rank": item.rank,
        "tags": list(item.tags or [])[:16],
        "transition_type": item.transition_type,
        "career_stage": item.career_stage,
        "context_excerpt": excerpt,
    }

logger = logging.getLogger(__name__)


def _strip_chunk_id_prefix(chunk: str) -> str:
    s = chunk.strip()
    if s.startswith("[") and "]" in s[:128]:
        end = s.index("]")
        return s[end + 1 :].lstrip()
    return s


def build_rag_context_block(
    sources: List[TrajectorySearchItem],
    raw_chunks: List[str],
    *,
    context_format: Literal["toon", "plain"],
    token_encoding: str = "o200k_base",
    include_token_stats: bool = True,
    slim_rows: bool = True,
) -> Tuple[str, Optional[RAGContextTokenStats]]:
    """
    Build the inner CONTEXT body (without the outer ``CONTEXT:`` wrapper from the router).

    * **plain** — legacy excerpt blocks joined by ``---`` (no token stats).
    * **toon** — full trajectory rows as TOON; optional JSON vs TOON tiktoken stats
      (``include_token_stats=False`` skips a second tokenization pass for lower latency).
    """
    if not sources:
        return "(No matching trajectories in the catalog.)", None

    if context_format == "plain":
        return "\n\n---\n\n".join(raw_chunks), None

    rows: List[dict[str, Any]] = []
    for item, chunk in zip(sources, raw_chunks):
        ex = _strip_chunk_id_prefix(chunk)
        if slim_rows:
            rows.append(_slim_trajectory_row(item, ex))
        else:
            row = item.model_dump(mode="json")
            row["context_excerpt"] = ex
            rows.append(row)

    payload = {"retrieved_paths": rows}
    compact_json = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)

    try:
        toon_body = encode(payload)
        metrics = (
            estimate_savings(payload, encoding=token_encoding)
            if include_token_stats
            else None
        )
    except Exception as e:
        logger.warning("TOON encode/metrics failed, falling back to compact JSON: %s", e)
        return (
            "Format: JSON (TOON unavailable for this payload)\n" + compact_json,
            None,
        )

    stats: Optional[RAGContextTokenStats] = None
    if metrics is not None:
        stats = RAGContextTokenStats(
            token_encoding=token_encoding,
            json_tokens=int(metrics["json_tokens"]),
            toon_tokens=int(metrics["toon_tokens"]),
            tokens_saved=int(metrics["savings"]),
            savings_percent=round(float(metrics["savings_percent"]), 4),
            compact_json_characters=len(compact_json),
            toon_characters=len(toon_body),
        )
        logger.info(
            "RAG context TOON token savings (%s encoding): saved %s tokens "
            "(JSON=%s vs TOON=%s, %.2f%% reduction, paths=%s)",
            token_encoding,
            stats.tokens_saved,
            stats.json_tokens,
            stats.toon_tokens,
            stats.savings_percent,
            len(rows),
        )
    header = (
        "Format: TOON (Token-Oriented Object Notation). "
        "Tabular blocks look like `retrieved_paths[N]{fields}:` with one row per path; "
        "parse as structured records.\n\n"
    )
    return header + toon_body, stats
