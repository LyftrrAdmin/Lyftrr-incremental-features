"""Backfill ``career_trajectories.embedding`` for rows where it is NULL.

Uses the same text selection as ``trajectory_persist`` (``embedding_text`` else
search blob from ``document`` else title) and the configured embedding provider.

Run inside the AI image (see ``scripts/seed_trajectories.py`` docstring) or on the host
with ``DATABASE_URL`` and ``PYTHONPATH`` pointing at ``apps/AI``:

  cd apps/AI && pip install -r requirements.txt
  export DATABASE_URL=...
  export LLM_EMBEDDING_PROVIDER=mock   # or vertex + GCP
  python scripts/backfill_trajectory_embeddings.py
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path
from typing import Any

_AI_ROOT = Path(__file__).resolve().parent.parent
if str(_AI_ROOT) not in sys.path:
    sys.path.insert(0, str(_AI_ROOT))

from app.db import close_pool, get_pool  # noqa: E402
from app.llm.factory import get_embedding_provider  # noqa: E402
from app.services.embedding_vector import (  # noqa: E402
    assert_embedding_width,
    format_vector_param,
    text_for_trajectory_embedding,
)
from app.services.trajectory_persist import build_search_blob  # noqa: E402


def _row_from_record(r: Any) -> dict[str, Any]:
    doc = r["document"]
    if isinstance(doc, str):
        doc = json.loads(doc)
    if not isinstance(doc, dict):
        doc = {}
    row = dict(doc)
    row["trajectory_id"] = r["trajectory_id"]
    if r.get("embedding_text") is not None:
        row["embedding_text"] = r["embedding_text"]
    if r.get("title") is not None:
        row["title"] = r["title"]
    return row


async def _run(limit: int | None, batch_size: int) -> int:
    dsn = os.environ.get("DATABASE_URL", "").strip()
    if not dsn:
        print("error: DATABASE_URL is required", file=sys.stderr)
        sys.exit(1)

    pool = await get_pool()
    prov = get_embedding_provider()
    updated = 0

    async with pool.acquire() as conn:
        lim_sql = f"LIMIT {int(limit)}" if limit is not None else ""
        rows = await conn.fetch(
            f"""
            SELECT trajectory_id, title, embedding_text, document
            FROM career_trajectories
            WHERE embedding IS NULL
            ORDER BY trajectory_id
            {lim_sql}
            """
        )

    for i in range(0, len(rows), batch_size):
        chunk = rows[i : i + batch_size]
        texts: list[str] = []
        tids: list[str] = []
        for r in chunk:
            row = _row_from_record(r)
            blob = build_search_blob(row)
            t = text_for_trajectory_embedding(row, search_blob=blob)
            texts.append(t if t.strip() else " ")
            tids.append(str(r["trajectory_id"]))

        vecs = await prov.embed(texts)
        if len(vecs) != len(tids):
            raise RuntimeError("embedding batch size mismatch")

        async with pool.acquire() as conn:
            async with conn.transaction():
                for tid, vec in zip(tids, vecs):
                    assert_embedding_width(vec)
                    lit = format_vector_param(vec)
                    await conn.execute(
                        """
                        UPDATE career_trajectories
                        SET embedding = $1::vector
                        WHERE trajectory_id = $2 AND embedding IS NULL
                        """,
                        lit,
                        tid,
                    )
                    updated += 1

    await close_pool()
    return updated


def main() -> None:
    parser = argparse.ArgumentParser(description="Backfill pgvector embeddings for trajectories.")
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Max rows to update (default: all NULL embeddings).",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=32,
        help="Embedding API batch size (default 32).",
    )
    args = parser.parse_args()
    n = asyncio.run(_run(args.limit, max(1, args.batch_size)))
    print(f"Updated {n} row(s).")


if __name__ == "__main__":
    main()
