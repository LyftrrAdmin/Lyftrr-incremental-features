from typing import Any, List, Optional

from fastapi import APIRouter, HTTPException, Query

from ..db import get_pool
from ..schemas import TrajectoryDetailResponse, TrajectorySearchItem, TrajectorySearchResponse

router = APIRouter(prefix="/trajectories", tags=["trajectories"])


@router.get("/search", response_model=TrajectorySearchResponse)
async def search_trajectories(
    q: Optional[str] = Query(None, description="Full-text + title / alias matching"),
    industry: Optional[str] = Query(None),
    transition_type: Optional[str] = Query(None),
    career_stage: Optional[str] = Query(None),
    tags: Optional[List[str]] = Query(None),
    limit: int = Query(20, ge=1, le=50),
):
    pool = await get_pool()
    q_trim = (q or "").strip()
    rank_sql = (
        "ts_rank_cd(search_tsv, websearch_to_tsquery('english', $1))"
        if q_trim
        else "0.0::float"
    )

    async with pool.acquire() as conn:
        if q_trim:
            needle = f"%{q_trim}%"
            sql = f"""
                SELECT trajectory_id, title, subtitle, start_title, target_title,
                       industry, function, transition_type, career_stage, tags,
                       {rank_sql} AS rank
                FROM career_trajectories
                WHERE (
                  search_tsv @@ websearch_to_tsquery('english', $1)
                  OR start_title ILIKE $2 OR target_title ILIKE $3
                  OR EXISTS (
                    SELECT 1 FROM unnest(start_aliases) a WHERE a ILIKE $2
                  )
                  OR EXISTS (
                    SELECT 1 FROM unnest(target_aliases) b WHERE b ILIKE $3
                  )
                )
            """
            base_params: List[Any] = [q_trim, needle, needle]
            extra_idx = 4
            extras: List[str] = []
            if industry:
                extras.append(f"AND industry = ${extra_idx}")
                base_params.append(industry)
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
            base_params.append(limit)
            rows = await conn.fetch(sql, *base_params)
        else:
            extras = []
            bp: List[Any] = []
            n = 1
            if industry:
                extras.append(f"AND industry = ${n}")
                bp.append(industry)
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
            sql = """
                SELECT trajectory_id, title, subtitle, start_title, target_title,
                       industry, function, transition_type, career_stage, tags,
                       0.0::float AS rank
                FROM career_trajectories
                WHERE TRUE
            """ + " ".join(extras) + f" ORDER BY title ASC LIMIT ${n}"
            bp.append(limit)
            rows = await conn.fetch(sql, *bp)

    results = [
        TrajectorySearchItem(
            trajectory_id=r["trajectory_id"],
            title=r["title"],
            subtitle=r["subtitle"],
            start_title=r["start_title"],
            target_title=r["target_title"],
            industry=r["industry"],
            function=r["function"],
            transition_type=r["transition_type"],
            career_stage=r["career_stage"],
            tags=list(r["tags"] or []),
            rank=float(r["rank"] or 0),
        )
        for r in rows
    ]
    return TrajectorySearchResponse(query=q_trim, count=len(results), results=results)


@router.get("/{trajectory_id}", response_model=TrajectoryDetailResponse)
async def get_trajectory(trajectory_id: str):
    pool = await get_pool()
    async with pool.acquire() as conn:
        row = await conn.fetchrow(
            "SELECT trajectory_id, document FROM career_trajectories WHERE trajectory_id = $1",
            trajectory_id,
        )
    if not row:
        raise HTTPException(status_code=404, detail="Trajectory not found")
    doc = row["document"]
    payload = dict(doc) if hasattr(doc, "keys") else doc
    return TrajectoryDetailResponse(trajectory_id=row["trajectory_id"], document=payload)
