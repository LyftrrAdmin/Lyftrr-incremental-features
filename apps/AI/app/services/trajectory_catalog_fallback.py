"""Shared LLM catalog generation fallback for RAG and BFF product paths."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, List, Optional

import httpx

from ..config import get_settings
from ..llm.factory import get_chat_provider
from ..observability import emit_json
from ..schemas import TrajectorySearchItem
from .query_normalize import normalize_rag_query_fingerprint
from .trajectory_generation import (
    generate_trajectory_document,
    generate_trajectory_document_grounded,
    generate_trajectory_from_profile,
    generate_trajectory_from_profile_grounded,
)
from .trajectory_persist import upsert_trajectory_document
from .trajectory_retrieval import (
    fetch_generated_by_profile_fingerprint,
    fetch_generated_by_rag_fingerprint,
    trajectory_item_from_document,
)
from .movement_classify import Movement

log = logging.getLogger("app.trajectory_catalog_fallback")


@dataclass
class ProfileFallbackContext:
    current_role: str = ""
    target_role: str = ""
    industry: str = ""
    career_ambition: str | None = None
    movement: Movement | None = None
    start_level_id: str | None = None
    target_level_id: str | None = None
    near_miss_titles: List[str] | None = None
    skill_keys: List[str] | None = None
    movement_type: str | None = None
    salary_dip_comfort: str | None = None
    years_experience: int | None = None
    level_distance: int | None = None


def normalize_profile_fingerprint(
    ctx: ProfileFallbackContext,
    *,
    movement: Movement | None = None,
) -> str:
    mov = (movement or ctx.movement or Movement.UNKNOWN).value
    parts = [
        (ctx.start_level_id or ctx.current_role or "").lower().strip(),
        (ctx.target_level_id or ctx.target_role or "").lower().strip(),
        mov,
        (ctx.industry or "").lower().strip(),
        (ctx.movement_type or "").lower().strip(),
        (ctx.salary_dip_comfort or "").lower().strip(),
    ]
    if ctx.skill_keys:
        parts.append(",".join(sorted(ctx.skill_keys)))
    return "|".join(" ".join(p.split()) for p in parts if p)


async def ensure_catalog_entry_for_query(
    conn: Any,
    query: str,
    *,
    rag_fingerprint: str | None = None,
    profile_ctx: ProfileFallbackContext | None = None,
    force_regenerate: bool = False,
) -> TrajectorySearchItem:
    """Reuse generated row or create one via LLM; persists to catalog.

    ``force_regenerate=True`` skips the fingerprint-based reuse lookup, so a
    fresh LLM generation always happens. Used by the trajectory reflexion
    agent's bounded retry (see ``services/trajectory_reflexion.py``): a plain
    re-call here would otherwise just return the SAME cached row keyed by
    the profile fingerprint (which doesn't change between attempts) --
    silently making the "retry with feedback" a no-op that reproduces the
    exact draft reflexion just rejected.
    """
    if not force_regenerate:
        if profile_ctx is not None:
            fp = normalize_profile_fingerprint(profile_ctx)
            reuse = await fetch_generated_by_profile_fingerprint(conn, fp)
            if reuse is not None:
                item, _ = reuse
                emit_json(log, logging.INFO, "bff.llm_fallback", branch="reused_profile", fingerprint_len=len(fp))
                return item
        else:
            fp = rag_fingerprint or normalize_rag_query_fingerprint(query)
            reuse = await fetch_generated_by_rag_fingerprint(conn, fp)
            if reuse is not None:
                item, _ = reuse
                emit_json(log, logging.INFO, "rag.llm_fallback", branch="reused_query", fingerprint_len=len(fp))
                return item

    settings = get_settings()
    use_grounded = settings.trajectory_grounded_salary_enabled
    if profile_ctx is not None:
        use_grounded = use_grounded and settings.trajectory_bff_grounded_salary_enabled
    chat = get_chat_provider()
    try:
        if profile_ctx is not None:
            if use_grounded:
                doc = await generate_trajectory_from_profile_grounded(
                    query,
                    chat,
                    profile_ctx=profile_ctx,
                )
            else:
                doc = await generate_trajectory_from_profile(query, chat, profile_ctx=profile_ctx)
            doc["profile_fingerprint"] = normalize_profile_fingerprint(profile_ctx)
        else:
            if use_grounded:
                doc = await generate_trajectory_document_grounded(
                    query,
                    chat,
                    industry="",
                )
            else:
                doc = await generate_trajectory_document(query, chat)
            doc["rag_query_fingerprint"] = fp
    except httpx.HTTPError as e:
        raise RuntimeError(f"LLM unreachable for catalog generation: {e!s}") from e
    except Exception as e:
        if use_grounded:
            emit_json(
                log,
                logging.WARNING,
                "grounded.salary_fallback",
                error=str(e),
            )
            if profile_ctx is not None:
                doc = await generate_trajectory_from_profile(query, chat, profile_ctx=profile_ctx)
                doc["profile_fingerprint"] = normalize_profile_fingerprint(profile_ctx)
            else:
                doc = await generate_trajectory_document(query, chat)
                doc["rag_query_fingerprint"] = fp
        else:
            raise

    if profile_ctx:
        if profile_ctx.start_level_id:
            doc["start_level_id"] = profile_ctx.start_level_id
        if profile_ctx.target_level_id:
            doc["target_level_id"] = profile_ctx.target_level_id

    await upsert_trajectory_document(conn, doc, is_generated=True)
    emit_json(
        log,
        logging.INFO,
        "bff.llm_fallback" if profile_ctx else "rag.llm_fallback",
        branch="generated_new",
        trajectory_id=str(doc.get("trajectory_id") or ""),
    )
    return trajectory_item_from_document(doc, 0.0)
