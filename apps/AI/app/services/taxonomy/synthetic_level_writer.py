"""Persist a synthesized level as real taxonomy rows, atomically and once.

Six rows across six tables in one transaction, in an order the foreign keys
dictate rather than one chosen for readability:

1. ``role_tracks``          -- ``role_levels.track_id`` references it
2. ``role_levels``          -- ``role_level_skills.level_id`` and
                               ``profiles.resolved_current_level_id`` reference it
3. ``skills``               -- ``user_skills.skill_key`` references ``skills(key)``,
                               so without this the questionnaire renders and then
                               throws an FK violation on the user's first answer
4. ``role_level_skills``    -- the expectations the questionnaire actually reads
5. ``role_aliases``         -- **this row is the cache**: the next user with this
                               title resolves on tier 1 and never reaches an LLM
6. ``role_level_synthesis`` -- provenance, and the idempotence guarantee

Never repair a partial write. A ``role_levels`` row with no ``role_level_skills``
rows produces ``no_expected_skills`` forever for that title, which is worse than
the error card the user would otherwise have seen -- hence one transaction and no
per-step recovery.

Two things carry the concurrency guarantee, and neither is the alias table:
``pg_advisory_xact_lock`` on the normalized title serializes writers, and
``role_level_synthesis.normalized_title`` is a primary key. ``role_aliases`` is
unique on ``(level_id, alias_normalized)``, *not* on ``alias_normalized`` alone,
so the database would happily let two levels claim one title; that is why
``alias_writer.apply_alias`` checks for an incumbent in application code and why
row 6 rather than row 5 is what makes this idempotent.

Each step is its own coroutine so a test can force a failure at any one of them
and assert that all six tables are left empty.
"""

from __future__ import annotations

import json
import logging
import re
import time
from dataclasses import dataclass
from typing import Any, Sequence

from ...observability import emit_json
from .alias_writer import apply_alias
from .loader import _is_undefined_column, invalidate_taxonomy_cache, normalize_role_token
from .prompts import PROMPT_VERSION
from .role_level_skills_loader import invalidate_role_level_skills_cache
from .synthesis_schemas import SynthesizedLevel

log = logging.getLogger("app.taxonomy.synthetic_level_writer")

SYNTHETIC_TRACK_PREFIX = "synth_"
ALIAS_SOURCE = "llm_synthesis"
SKILL_SOURCE = "llm_synthesis"
SYNTHETIC_SKILL_CATEGORY = "other"

_SLUG_RE = re.compile(r"[^a-z0-9]+")


@dataclass(frozen=True)
class WrittenLevel:
    level_id: str
    track_id: str
    ordinal: int
    canonical_title: str
    normalized_title: str
    #: False when this call found an existing provenance row and wrote nothing.
    created: bool


def synthetic_track_id(function_slug: str) -> str:
    return f"{SYNTHETIC_TRACK_PREFIX}{function_slug.strip().lower()}"


def title_slug(title: str) -> str:
    """Readable, stable slug for the level id's local part.

    Not ``normalize_role_token``: that strips separators entirely, so
    "Junior Legal Associate" would become ``juniorlegalassociate``. The
    normalized token is still what keys the alias and the advisory lock -- the
    place normalization has to be shared -- while the id stays legible in a log
    line and a ``role_resolution_meta`` blob.
    """
    return _SLUG_RE.sub("_", (title or "").strip().lower()).strip("_")


async def _write_track(conn: Any, *, track_id: str, synthesized: SynthesizedLevel) -> None:
    await conn.execute(
        """
        INSERT INTO role_tracks (track_id, display_name, industry, function, is_synthetic)
        VALUES ($1, $2, $3, $4, true)
        ON CONFLICT (track_id) DO NOTHING
        """,
        track_id,
        synthesized.function_slug.replace("_", " ").title(),
        synthesized.industry,
        synthesized.function_slug,
    )


async def _allocate_ordinal(conn: Any, *, track_id: str) -> int:
    """Next free ordinal in the track -- an allocation counter, not a seniority.

    ``role_levels`` carries ``UNIQUE (track_id, ordinal)``, and two synthetic
    roles in one function at the same seniority is the common case rather than
    the exception ("Junior Legal Associate" and "Legal Analyst I" both read as
    ordinal 1). Allocating ``max(ordinal) + 1`` inside the advisory lock
    satisfies the constraint by construction.

    The *seniority* signal lives in ``SynthesizedLevel.seniority_rank`` and in
    the ``min_proficiency`` values the questionnaire actually reads. This is safe
    only because synthetic levels are excluded from skills ranking and the fuzzy
    tier, both of which do read ``ordinal`` as seniority -- see
    ``tests/test_role_synthesis_isolation.py``, which is why that test is
    blocking.
    """
    current = await conn.fetchval(
        "SELECT max(ordinal) FROM role_levels WHERE track_id = $1", track_id
    )
    return int(current or 0) + 1


_INSERT_LEVEL_WITH_SENIORITY = """
    INSERT INTO role_levels (
        level_id, track_id, ordinal, canonical_title, is_synthetic, seniority_rank
    )
    VALUES ($1, $2, $3, $4, true, $5)
    ON CONFLICT (level_id) DO NOTHING
"""

_INSERT_LEVEL_WITHOUT_SENIORITY = """
    INSERT INTO role_levels (
        level_id, track_id, ordinal, canonical_title, is_synthetic
    )
    VALUES ($1, $2, $3, $4, true)
    ON CONFLICT (level_id) DO NOTHING
"""


async def _write_level(
    conn: Any,
    *,
    level_id: str,
    track_id: str,
    ordinal: int,
    canonical_title: str,
    seniority_rank: int | None = None,
) -> None:
    """Insert the level, degrading if ``seniority_rank`` has not been migrated.

    ``seniority_rank`` arrives with 014_role_level_seniority_rank.sql. Naming it
    unconditionally makes this statement raise ``UndefinedColumnError`` against
    an un-migrated database, and ``internal_taxonomy`` logs-and-continues on
    that -- so role synthesis would stop working entirely with no user-visible
    error. The read path already degrades the same way
    (``loader._fetch_first_supported``); the write path must match it.

    The first attempt runs inside a nested ``conn.transaction()``, which asyncpg
    implements as a SAVEPOINT of the caller's transaction rather than a second
    one. That matters: in Postgres a failed statement aborts the enclosing
    transaction, so without the savepoint the retry -- and every one of the four
    writes after it -- would fail with "current transaction is aborted" and this
    module's never-repair-a-partial-write guarantee would turn into an
    always-fail. Rolling back to the savepoint discards only the failed INSERT.

    Detection is ``loader._is_undefined_column``, deliberately not a bare
    ``except Exception``: a transient failure must abort the whole synthesis,
    not quietly write a level with unknown seniority.
    """
    args = (level_id, track_id, ordinal, canonical_title)
    try:
        async with conn.transaction():
            await conn.execute(_INSERT_LEVEL_WITH_SENIORITY, *args, seniority_rank)
        return
    except Exception as exc:  # noqa: BLE001 - inspected, not swallowed
        if not _is_undefined_column(exc):
            raise
        log.info(
            "taxonomy.synthesis role_levels insert degraded: no seniority_rank column "
            "(migration 014 not applied); writing level_id=%s without it",
            level_id,
        )
    await conn.execute(_INSERT_LEVEL_WITHOUT_SENIORITY, *args)


async def _write_skills(conn: Any, *, synthesized: SynthesizedLevel) -> Sequence[str]:
    """Create any skill keys the catalog does not have yet. Returns the new ones.

    ``verified = false`` is the established convention for keys created from user
    activity: valid on profiles, excluded from the search and recommendation
    catalog until an admin promotes them.
    """
    created: list[str] = []
    for skill in synthesized.skills:
        row = await conn.fetchrow(
            """
            INSERT INTO skills (key, label, category, verified)
            VALUES ($1, $2, $3, false)
            ON CONFLICT (key) DO NOTHING
            RETURNING key
            """,
            skill.skill_key,
            skill.label,
            SYNTHETIC_SKILL_CATEGORY,
        )
        if row is not None:
            created.append(skill.skill_key)
    return created


async def _write_level_skills(conn: Any, *, level_id: str, synthesized: SynthesizedLevel) -> None:
    for skill in synthesized.skills:
        await conn.execute(
            """
            INSERT INTO role_level_skills (level_id, skill_key, importance, min_proficiency, source)
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (level_id, skill_key) DO NOTHING
            """,
            level_id,
            skill.skill_key,
            skill.importance,
            skill.min_proficiency,
            SKILL_SOURCE,
        )


async def _write_alias(conn: Any, *, level_id: str, title: str) -> None:
    """Write the alias through apply_alias, not a second insert.

    That keeps the incumbent-owner refusal in one place: if some other level
    already owns this normalized title, the alias is refused rather than
    silently re-pointed, and every existing user on that title stays where they
    are. A refusal is not fatal here -- the level and its expectations are still
    written, and the title simply does not become a tier-1 cache entry.
    """
    result = await apply_alias(conn, level_id=level_id, alias=title, source=ALIAS_SOURCE)
    if not result.applied:
        log.warning(
            "taxonomy.synthesis alias not applied level_id=%s reason=%s collided_with=%s",
            level_id,
            result.reason,
            result.collided_with,
        )


async def _resolve_attribution(conn: Any, user_id: str | None) -> str | None:
    """Return ``user_id`` only if ``users`` actually has it, else ``None``.

    ``role_level_synthesis.synthesized_by`` references ``users(id)``, so an id
    that is not there fails the insert and takes the whole transaction with it --
    losing a synthesis that had already succeeded, over a column the schema
    deliberately makes nullable. Attribution is for abuse tracking and the
    per-user cap, not for anything user-facing, so an unattributed row is a far
    better outcome than no row.

    One primary-key lookup, and a malformed id degrades the same way rather than
    raising.
    """
    if not user_id:
        return None
    try:
        found = await conn.fetchval("SELECT 1 FROM users WHERE id = $1::uuid", user_id)
    except Exception:
        log.warning("taxonomy.synthesis attribution lookup failed; writing unattributed")
        return None
    if found:
        return user_id
    log.warning("taxonomy.synthesis attribution skipped: unknown user, writing unattributed")
    return None


async def _write_provenance(
    conn: Any,
    *,
    normalized_title: str,
    level_id: str,
    raw_title: str,
    model: str,
    prompt_version: str,
    synthesized: SynthesizedLevel,
    user_id: str | None,
    origin: str = "current",
) -> None:
    """Write the provenance row.

    ``origin`` is the leg that asked for this synthesis, and it is a triage
    signal for the editorial queue: an aspirational *target* title is likelier
    to be vague than a title someone actually holds, so target-origin rows
    deserve review first.

    Read it as "the leg that synthesized this title **first**".
    ``normalized_title`` is this table's primary key and the ``ON CONFLICT DO
    NOTHING`` below is what makes a repeat request idempotent, so the value is
    never updated afterwards. A row marked ``current`` may well also be
    somebody's target. Nothing branches on it.
    """
    await conn.execute(
        """
        INSERT INTO role_level_synthesis (
            normalized_title, level_id, raw_title, model, prompt_version,
            raw_response, status, synthesized_by, synthesis_origin
        )
        VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'active', $7::uuid, $8)
        ON CONFLICT (normalized_title) DO NOTHING
        """,
        normalized_title,
        level_id,
        raw_title,
        model,
        prompt_version,
        json.dumps(synthesized.model_dump()),
        user_id,
        origin,
    )


async def _existing(conn: Any, *, normalized_title: str) -> WrittenLevel | None:
    row = await conn.fetchrow(
        """
        SELECT s.normalized_title, l.level_id, l.track_id, l.ordinal, l.canonical_title
        FROM role_level_synthesis s
        JOIN role_levels l ON l.level_id = s.level_id
        WHERE s.normalized_title = $1
        """,
        normalized_title,
    )
    if row is None:
        return None
    return WrittenLevel(
        level_id=str(row["level_id"]),
        track_id=str(row["track_id"]),
        ordinal=int(row["ordinal"]),
        canonical_title=str(row["canonical_title"]),
        normalized_title=str(row["normalized_title"]),
        created=False,
    )


async def write_synthetic_level(
    conn: Any,
    *,
    title: str,
    synthesized: SynthesizedLevel,
    model: str = "unknown",
    prompt_version: str = PROMPT_VERSION,
    user_id: str | None = None,
    origin: str = "current",
) -> WrittenLevel | None:
    """Write ``synthesized`` as taxonomy rows for ``title``, once, atomically.

    Returns the level -- freshly written (``created=True``) or the one an earlier
    call already wrote (``created=False``) -- or ``None`` if the title normalizes
    to nothing. Raises nothing on the happy path; a database failure propagates
    after the transaction has rolled back, because a caller that cannot write
    must not be told it succeeded.
    """
    normalized = normalize_role_token(title)
    if not normalized:
        return None

    started = time.perf_counter()

    async with conn.transaction():
        # First, before reading anything. A second request for the same title
        # blocks here and then takes the cache-hit path below rather than
        # synthesizing a second time.
        await conn.execute("SELECT pg_advisory_xact_lock(hashtext($1))", normalized)

        existing = await _existing(conn, normalized_title=normalized)
        if existing is not None:
            emit_json(
                log,
                logging.INFO,
                "taxonomy.synthesis.write_skipped",
                normalized_key=normalized,
                reason="already_synthesized",
                level_id=existing.level_id,
            )
            return existing

        track_id = synthetic_track_id(synthesized.function_slug)
        level_id = f"{track_id}.{title_slug(synthesized.canonical_title)}"

        await _write_track(conn, track_id=track_id, synthesized=synthesized)
        ordinal = await _allocate_ordinal(conn, track_id=track_id)
        await _write_level(
            conn,
            level_id=level_id,
            track_id=track_id,
            ordinal=ordinal,
            canonical_title=synthesized.canonical_title,
            seniority_rank=synthesized.seniority_rank,
        )
        created_skills = await _write_skills(conn, synthesized=synthesized)
        await _write_level_skills(conn, level_id=level_id, synthesized=synthesized)
        await _write_alias(conn, level_id=level_id, title=title)
        await _write_provenance(
            conn,
            normalized_title=normalized,
            level_id=level_id,
            raw_title=title,
            model=model,
            prompt_version=prompt_version,
            synthesized=synthesized,
            user_id=await _resolve_attribution(conn, user_id),
            origin=origin,
        )

    # After the commit, and in this same call rather than at the next restart:
    # every index the loader holds is a module global, so without this the rows
    # exist and resolution cannot see them. apply_alias already invalidated the
    # taxonomy cache mid-transaction; doing it again here is what makes the
    # rolled-back case harmless and the expectations cache correct too.
    invalidate_taxonomy_cache()
    invalidate_role_level_skills_cache()

    emit_json(
        log,
        logging.INFO,
        "taxonomy.synthesis.written",
        normalized_key=normalized,
        level_id=level_id,
        track_id=track_id,
        ordinal=ordinal,
        skill_count=len(synthesized.skills),
        new_skill_keys=len(created_skills),
        duration_ms=round((time.perf_counter() - started) * 1000, 2),
    )
    return WrittenLevel(
        level_id=level_id,
        track_id=track_id,
        ordinal=ordinal,
        canonical_title=synthesized.canonical_title,
        normalized_title=normalized,
        created=True,
    )
