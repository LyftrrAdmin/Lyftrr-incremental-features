from typing import List, Optional

import httpx
from fastapi import APIRouter, HTTPException, Query

from ..config import get_settings
from ..db import get_pool
from ..llm.factory import get_chat_provider
from ..schemas import (
    TrajectoryDetailResponse,
    TrajectoryRAGRequest,
    TrajectoryRAGResponse,
    TrajectorySearchResponse,
)
from ..services.query_normalize import rag_level_hints
from ..services.rag_toon_context import build_rag_context_block
from ..services.trajectory_retrieval import _document_payload, fetch_trajectory_search

router = APIRouter(prefix="/trajectories", tags=["trajectories"])

_RAG_SYSTEM = (
    "You are Lyftrr's career trajectory assistant. Answer using ONLY the CONTEXT excerpts "
    "(retrieved career paths). If the context does not contain enough information, say so "
    "and suggest how to refine the question or search. Be concise and actionable.\n\n"
    "Level alignment: Users may say shorthand IC levels (e.g. SDE1 = junior / Software Engineer I / "
    "entry-level developer). When the CONTEXT describes a different documented entry role "
    "(e.g. Senior Software Engineer), do not pretend the user is already at that level—explain "
    "the realistic ladder (promotions, scope, informal leadership) before the CONTEXT path fully applies."
)

_JUNIOR_TO_MGMT_NOTE = (
    "\n\nLEVEL NOTE (for the assistant): The user described an early-career IC start "
    "(e.g. SDE-1 / junior developer). Retrieved paths may target Engineering Manager but assume a "
    "later IC starting point in the JSON (e.g. Senior SDE). Summarize the CONTEXT but clearly "
    "state that moving from SDE-1 toward EM typically takes intermediate IC levels and leadership "
    "experience first—use only facts supported by CONTEXT."
)

_TOON_CONTEXT_HINT = (
    "\nWhen CONTEXT is in TOON (Token-Oriented Object Notation), keys are indented; "
    "arrays of paths use explicit length and table headers — read rows as structured career records."
)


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
    async with pool.acquire() as conn:
        q_trim, results, _ = await fetch_trajectory_search(
            conn,
            q=q,
            industry=industry,
            transition_type=transition_type,
            career_stage=career_stage,
            tags=tags,
            limit=limit,
            include_embedding_text=False,
        )
    return TrajectorySearchResponse(query=q_trim, count=len(results), results=results)


@router.post("/rag", response_model=TrajectoryRAGResponse)
async def rag_trajectories(body: TrajectoryRAGRequest):
    settings = get_settings()
    prov = (settings.llm_chat_provider or "mock").lower()
    if prov == "mock":
        raise HTTPException(
            status_code=503,
            detail=(
                "RAG requires a chat backend. Set LLM_CHAT_PROVIDER to ollama (local), "
                "openai_compatible / vllm (remote OpenAI-compatible API), or vertex "
                "(Vertex AI Gemini), configure the matching env vars in apps/AI/.env, "
                "and restart the AI service."
            ),
        )

    pool = await get_pool()
    async with pool.acquire() as conn:
        q_trim, sources, chunks = await fetch_trajectory_search(
            conn,
            q=body.q,
            industry=body.industry,
            transition_type=body.transition_type,
            career_stage=body.career_stage,
            tags=body.tags,
            limit=body.limit,
            include_embedding_text=True,
        )

    context_body, token_stats = build_rag_context_block(
        sources,
        chunks,
        context_format=body.context_format,
        token_encoding=settings.rag_token_metric_encoding,
        include_token_stats=settings.rag_toon_token_stats,
    )
    junior_ic, wants_mgmt = rag_level_hints(body.q)
    level_note = _JUNIOR_TO_MGMT_NOTE if (junior_ic and wants_mgmt) else ""
    user_content = (
        f"CONTEXT:\n{context_body}\n\nUSER QUESTION:\n{body.q.strip()}{level_note}"
    )
    system_text = _RAG_SYSTEM + (
        _TOON_CONTEXT_HINT if body.context_format == "toon" else ""
    )
    messages = [
        {"role": "system", "content": system_text},
        {"role": "user", "content": user_content},
    ]

    try:
        chat = get_chat_provider()
        answer = await chat.complete(messages)
    except httpx.HTTPError as e:
        if prov == "ollama":
            endpoint = settings.ollama_base_url or ""
        elif prov in ("openai_compatible", "vllm", "openai"):
            endpoint = settings.openai_compatible_base_url or ""
        else:
            endpoint = ""
        suffix = f" at {endpoint}" if endpoint else ""
        raise HTTPException(
            status_code=502,
            detail=f"Could not reach LLM ({prov}){suffix}: {e!s}",
        ) from e
    except ValueError as e:
        raise HTTPException(status_code=503, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"LLM error: {e!s}") from e

    if prov == "ollama":
        model_name = settings.ollama_chat_model
    elif prov in ("openai_compatible", "vllm", "openai"):
        model_name = settings.openai_compatible_model or None
    elif prov in ("vertex", "vertex_gemini", "gemini"):
        model_name = settings.gemini_chat_model or None
    else:
        model_name = None
    return TrajectoryRAGResponse(
        query=q_trim or body.q.strip(),
        answer=answer,
        model=model_name,
        retrieval_count=len(sources),
        sources=sources,
        context_format=body.context_format,
        token_stats=token_stats,
    )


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
    return TrajectoryDetailResponse(
        trajectory_id=row["trajectory_id"],
        document=_document_payload(row["document"]),
    )
