"""Load sample_trajectories.json into career_trajectories (upsert)."""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import date
from pathlib import Path

import psycopg
from psycopg.types.json import Json


def _parse_date(val: object) -> date | None:
    if val is None or val == "":
        return None
    if isinstance(val, date):
        return val
    return date.fromisoformat(str(val))


def _build_search_text(row: dict) -> str:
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
    parts.append(str(tr.get("title") or ""))
    parts.extend(str(x) for x in (tr.get("alternate_titles") or []))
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


UPSERT_SQL = """
INSERT INTO career_trajectories (
  trajectory_id, version, title, subtitle, created_date, last_updated,
  data_confidence_score, source_attribution, tags,
  industry, industry_sub_sector, function, function_specialization,
  transition_type, career_stage, difficulty,
  total_duration_months_min, total_duration_months_max,
  start_title, target_title, start_aliases, target_aliases,
  search_keywords, embedding_text, document, search_tsv
) VALUES (
  %(trajectory_id)s, %(version)s, %(title)s, %(subtitle)s, %(created_date)s, %(last_updated)s,
  %(data_confidence_score)s, %(source_attribution)s, %(tags)s,
  %(industry)s, %(industry_sub_sector)s, %(function)s, %(function_specialization)s,
  %(transition_type)s, %(career_stage)s, %(difficulty)s,
  %(total_duration_months_min)s, %(total_duration_months_max)s,
  %(start_title)s, %(target_title)s, %(start_aliases)s, %(target_aliases)s,
  %(search_keywords)s, %(embedding_text)s, %(document)s,
  to_tsvector('english', %(search_blob)s)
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


def main() -> None:
    parser = argparse.ArgumentParser(description="Upsert trajectories from JSON into Postgres.")
    parser.add_argument(
        "--file",
        type=Path,
        default=None,
        help="Path to JSON array (default: apps/AI/sample_trajectories.json)",
    )
    args = parser.parse_args()

    root = Path(__file__).resolve().parents[1]
    json_path = args.file or (root / "sample_trajectories.json")
    if not json_path.is_file():
        print(f"error: file not found: {json_path}", file=sys.stderr)
        sys.exit(1)

    dsn = os.environ.get("DATABASE_URL", "").strip()
    if not dsn:
        print("error: DATABASE_URL is required", file=sys.stderr)
        sys.exit(1)

    raw = json.loads(json_path.read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        print("error: JSON root must be an array", file=sys.stderr)
        sys.exit(1)

    count = 0
    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            for row in raw:
                if not isinstance(row, dict):
                    continue
                sr = row.get("start_role") or {}
                tr = row.get("target_role") or {}
                start_aliases = [str(x) for x in (sr.get("alternate_titles") or [])]
                target_aliases = [str(x) for x in (tr.get("alternate_titles") or [])]
                search_blob = _build_search_text(row)
                payload = {
                    "trajectory_id": row["trajectory_id"],
                    "version": row.get("version"),
                    "title": row["title"],
                    "subtitle": row.get("subtitle"),
                    "created_date": _parse_date(row.get("created_date")),
                    "last_updated": _parse_date(row.get("last_updated")),
                    "data_confidence_score": row.get("data_confidence_score"),
                    "source_attribution": row.get("source_attribution"),
                    "tags": row.get("tags"),
                    "industry": row.get("industry"),
                    "industry_sub_sector": row.get("industry_sub_sector"),
                    "function": row.get("function"),
                    "function_specialization": row.get("function_specialization"),
                    "transition_type": row.get("transition_type"),
                    "career_stage": row.get("career_stage"),
                    "difficulty": row.get("difficulty"),
                    "total_duration_months_min": row.get("total_duration_months_min"),
                    "total_duration_months_max": row.get("total_duration_months_max"),
                    "start_title": sr.get("title"),
                    "target_title": tr.get("title"),
                    "start_aliases": start_aliases,
                    "target_aliases": target_aliases,
                    "search_keywords": row.get("search_keywords"),
                    "embedding_text": row.get("embedding_text"),
                    "document": Json(row),
                    "search_blob": search_blob,
                }
                cur.execute(UPSERT_SQL, payload)
                count += 1
        conn.commit()

    print(f"Upserted {count} trajectories from {json_path}")


if __name__ == "__main__":
    main()
