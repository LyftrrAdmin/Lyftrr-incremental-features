"""Shared RAG pipeline for synchronous ``POST /trajectories/rag`` and async job runs.

Lexical retrieval: ``trajectory_retrieval.fetch_trajectory_search`` (see
``../../docs/trajectory-lexical-retrieval.md``).
"""

from __future__ import annotations

import logging
import time
from collections.abc import Awaitable, Callable
from typing import List, Optional, Tuple

import httpx
from fastapi import HTTPException

from ..config import get_settings
from ..db import get_pool
from ..llm.factory import get_chat_provider
from ..observability import emit_json, search_query_shape
from ..schemas import TrajectoryRAGHit, TrajectoryRAGRequest, TrajectoryRAGResponse, TrajectorySearchItem
from ..services.query_normalize import normalize_rag_query_fingerprint, rag_level_hints
from ..services.rag_toon_context import build_rag_context_block
from ..services.trajectory_generation import generate_trajectory_document
from ..services.trajectory_persist import upsert_trajectory_document
from ..services.trajectory_retrieval import (
    fetch_generated_by_rag_fingerprint,
    fetch_trajectory_search,
    trajectory_item_from_document,
)

ProgressFn = Optional[Callable[[int, str], Awaitable[None]]]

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

_BRIEF_ANSWER_HINT = (
    "\n\nBrevity: Keep the answer under ~200 words unless the user clearly needs a numbered list. "
    "Prefer short paragraphs or bullets; skip preamble."
)

_TOON_CONTEXT_HINT = (
    "\nWhen CONTEXT is in TOON (Token-Oriented Object Notation), keys are indented; "
    "arrays of paths use explicit length and table headers — read rows as structured career records."
)


def _rag_hit_score(rank: float, *, is_generated: bool) -> float:
    if is_generated:
        return 0.0
    r = float(rank or 0.0)
    return round(min(max(r, 0.0), 100.0) / 100.0, 4)


def _rag_trajectory_hits(sources: List[TrajectorySearchItem]) -> List[TrajectoryRAGHit]:
    out: List[TrajectoryRAGHit] = []
    for item in sources:
        doc = item.document or {}
        gen = bool(doc.get("is_generated"))
        out.append(
            TrajectoryRAGHit(
                trajectory_id=item.trajectory_id,
                is_generated=gen,
                score=_rag_hit_score(item.rank, is_generated=gen),
            )
        )
    return out


async def _noop_progress(_pct: int, _msg: str) -> None:
    return None


log = logging.getLogger("app.rag_pipeline")


async def run_rag_pipeline(
    body: TrajectoryRAGRequest,
    *,
    progress: ProgressFn = None,
) -> TrajectoryRAGResponse:
    """Run retrieval → optional catalog generation → LLM answer. Optional progress callback (0–100)."""
    p = progress or _noop_progress
    settings = get_settings()
    prov = (settings.llm_chat_provider or "mock").lower()
    t0 = time.perf_counter()
    last = t0

    def _span() -> tuple[float, float]:
        nonlocal last
        now = time.perf_counter()
        stage_ms = round((now - last) * 1000, 2)
        elapsed_ms = round((now - t0) * 1000, 2)
        last = now
        return stage_ms, elapsed_ms

    shape_base = search_query_shape(
        q_trimmed=(body.q or "").strip(),
        limit=body.limit,
        industry=body.industry,
        transition_type=body.transition_type,
        career_stage=body.career_stage,
        tags=body.tags,
    )

    emit_json(
        log,
        logging.INFO,
        "rag.pipeline_started",
        llm_provider=prov,
        context_format=body.context_format,
        min_rank=body.min_rank,
        **shape_base,
    )

    try:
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

        await p(10, "Searching career trajectory catalog")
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

        stage_ms, elapsed_ms = _span()
        emit_json(
            log,
            logging.INFO,
            "rag.step_retrieval",
            stage_ms=stage_ms,
            elapsed_ms=elapsed_ms,
            hit_count=len(sources),
            q_len=len(q_trim),
        )

        query_effective = (q_trim or body.q.strip()).strip()
        eff_min = (
            body.min_rank
            if body.min_rank is not None
            else settings.trajectory_rag_min_rank
        )
        await p(22, "Evaluating retrieval scores")
        rank_rejected = bool(
            sources
            and eff_min > 0
            and float(sources[0].rank or 0) < eff_min
        )
        if rank_rejected:
            sources = []
            chunks = []

        stage_ms, elapsed_ms = _span()
        emit_json(
            log,
            logging.INFO,
            "rag.step_rank_gate",
            stage_ms=stage_ms,
            elapsed_ms=elapsed_ms,
            eff_min_rank=eff_min,
            rank_rejected=rank_rejected,
            hit_count=len(sources),
        )

        gen_branch = "hits_only" if sources else "no_hits"
        if not sources and query_effective:
            await p(32, "Checking for existing generated path (deduplication)")
            fp = normalize_rag_query_fingerprint(query_effective)
            reuse: Optional[Tuple[TrajectorySearchItem, List[str]]] = None
            async with pool.acquire() as conn:
                reuse = await fetch_generated_by_rag_fingerprint(conn, fp)

            stage_ms, elapsed_ms = _span()
            emit_json(
                log,
                logging.INFO,
                "rag.step_dedup_lookup",
                stage_ms=stage_ms,
                elapsed_ms=elapsed_ms,
                fingerprint_len=len(fp),
                reuse_hit=reuse is not None,
            )

            if reuse is not None:
                hit_item, chunks = reuse
                sources = [hit_item]
                gen_branch = "reused_generated"
                await p(44, "Reusing saved trajectory for your question")
            else:
                await p(40, "Generating career path catalog entry (structure LLM)")
                chat = get_chat_provider()
                try:
                    doc = await generate_trajectory_document(query_effective, chat)
                except httpx.HTTPError as e:
                    raise HTTPException(
                        status_code=502,
                        detail=f"Could not reach LLM for trajectory generation ({prov}): {e!s}",
                    ) from e
                except ValueError as e:
                    raise HTTPException(
                        status_code=502,
                        detail=f"Trajectory generation returned invalid data: {e!s}",
                    ) from e
                doc["rag_query_fingerprint"] = fp
                stage_ms, elapsed_ms = _span()
                emit_json(
                    log,
                    logging.INFO,
                    "rag.step_catalog_generation",
                    stage_ms=stage_ms,
                    elapsed_ms=elapsed_ms,
                    trajectory_id=str(doc.get("trajectory_id") or ""),
                )
                await p(48, "Saving new trajectory to database")
                async with pool.acquire() as conn:
                    await upsert_trajectory_document(conn, doc, is_generated=True)
                sources = [trajectory_item_from_document(doc, 0.0)]
                et = (doc.get("embedding_text") or "").strip()
                title = str(doc.get("title") or "")
                subt = str(doc.get("subtitle") or "")
                chunk = et if et else f"{title}. {subt}".strip()
                tid = str(doc["trajectory_id"])
                chunks = [f"[{tid}] {chunk}"]
                gen_branch = "generated_new"
        elif not query_effective and not sources:
            gen_branch = "empty_query_no_sources"

        want_stats = body.include_token_stats or settings.rag_toon_token_stats
        await p(58, "Building RAG context (TOON or plain)")
        context_body, token_stats = build_rag_context_block(
            sources,
            chunks,
            context_format=body.context_format,
            token_encoding=settings.rag_token_metric_encoding,
            include_token_stats=want_stats,
            slim_rows=not body.full_documents_in_context,
        )
        stage_ms, elapsed_ms = _span()
        emit_json(
            log,
            logging.INFO,
            "rag.step_context_build",
            stage_ms=stage_ms,
            elapsed_ms=elapsed_ms,
            context_chars=len(context_body),
            gen_branch=gen_branch,
            token_stats=bool(token_stats),
        )

        junior_ic, wants_mgmt = rag_level_hints(body.q)
        level_note = _JUNIOR_TO_MGMT_NOTE if (junior_ic and wants_mgmt) else ""
        brief_note = _BRIEF_ANSWER_HINT if body.brief_answer else ""
        user_content = (
            f"CONTEXT:\n{context_body}\n\nUSER QUESTION:\n{body.q.strip()}{level_note}{brief_note}"
        )
        system_text = _RAG_SYSTEM + (
            _TOON_CONTEXT_HINT if body.context_format == "toon" else ""
        )
        messages = [
            {"role": "system", "content": system_text},
            {"role": "user", "content": user_content},
        ]

        await p(68, "Generating answer with language model")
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

        stage_ms, elapsed_ms = _span()
        emit_json(
            log,
            logging.INFO,
            "rag.step_llm_answer",
            stage_ms=stage_ms,
            elapsed_ms=elapsed_ms,
            answer_chars=len(answer or ""),
        )

        await p(92, "Finalizing response")
        if prov == "ollama":
            model_name = settings.ollama_chat_model
        elif prov in ("openai_compatible", "vllm", "openai"):
            model_name = settings.openai_compatible_model or None
        elif prov in ("vertex", "vertex_gemini", "gemini"):
            model_name = settings.gemini_chat_model or None
        else:
            model_name = None

        stage_ms, elapsed_ms = _span()
        emit_json(
            log,
            logging.INFO,
            "rag.pipeline_completed",
            stage_ms=stage_ms,
            elapsed_ms=elapsed_ms,
            retrieval_count=len(sources),
            model=model_name,
            gen_branch=gen_branch,
        )

        return TrajectoryRAGResponse(
            query=query_effective,
            answer=answer,
            model=model_name,
            retrieval_count=len(sources),
            trajectories=_rag_trajectory_hits(sources),
            context_format=body.context_format,
            token_stats=token_stats if want_stats else None,
        )
    except HTTPException as he:
        detail = he.detail if isinstance(he.detail, str) else str(he.detail)
        emit_json(
            log,
            logging.WARNING,
            "rag.pipeline_http_error",
            status_code=he.status_code,
            error_detail=detail[:500],
            elapsed_ms=round((time.perf_counter() - t0) * 1000, 2),
        )
        raise
    except Exception as e:
        emit_json(
            log,
            logging.ERROR,
            "rag.pipeline_error",
            error=str(e)[:500],
            elapsed_ms=round((time.perf_counter() - t0) * 1000, 2),
        )
        raise
