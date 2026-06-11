#!/usr/bin/env python3
"""Backfill sparse_embedding on career_trajectories when SPLADE_ENABLED."""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

import asyncpg

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.config import get_settings  # noqa: E402
from app.services.splade_embed import encode_document_sparse, format_sparsevec_literal  # noqa: E402
from app.services.trajectory_persist import build_search_blob  # noqa: E402


async def main() -> None:
    settings = get_settings()
    if not settings.splade_enabled:
        print("SPLADE_ENABLED=0 — skip")
        return
    db_url = os.environ.get("DATABASE_URL", "").strip()
    if not db_url:
        print("DATABASE_URL required", file=sys.stderr)
        sys.exit(1)
    conn = await asyncpg.connect(db_url)
    try:
        rows = await conn.fetch(
            """
            SELECT trajectory_id, title, subtitle, embedding_text, document,
                   start_title, target_title, tags, search_keywords
            FROM career_trajectories
            WHERE sparse_embedding IS NULL
            LIMIT 500
            """
        )
        n = 0
        for r in rows:
            doc = dict(r["document"] or {})
            doc.update(
                {
                    "title": r["title"],
                    "subtitle": r["subtitle"],
                    "embedding_text": r["embedding_text"],
                    "tags": list(r["tags"] or []),
                    "search_keywords": list(r["search_keywords"] or []),
                    "start_role": {"title": r["start_title"]},
                    "target_role": {"title": r["target_title"],
                    },
                }
            )
            blob = build_search_blob(doc)
            lit = format_sparsevec_literal(encode_document_sparse(blob))
            await conn.execute(
                "UPDATE career_trajectories SET sparse_embedding = $2::sparsevec WHERE trajectory_id = $1",
                r["trajectory_id"],
                lit,
            )
            n += 1
        print(f"backfill_trajectory_sparse_embeddings: updated={n}")
    finally:
        await conn.close()


if __name__ == "__main__":
    asyncio.run(main())
