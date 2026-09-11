"""Apply an approved alias to the taxonomy, and make it visible immediately.

The last mile of the editorial loop. Writing the row is the easy half; the half
that gets forgotten is that the loader caches every index in module globals, so
a freshly inserted alias stays invisible until the process restarts. The write
and the invalidation belong in the same call, or approving a proposal looks like
it worked while changing nothing.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

from .loader import invalidate_taxonomy_cache, normalize_role_token

log = logging.getLogger("app.taxonomy.alias_writer")


@dataclass(frozen=True)
class AliasApplyResult:
    applied: bool
    alias_key: str
    level_id: str
    collided_with: str | None = None
    reason: str = ""


async def apply_alias(
    conn: Any, *, level_id: str, alias: str, source: str = "editorial_queue"
) -> AliasApplyResult:
    """Insert ``alias`` for ``level_id`` if the normalized key is free.

    Idempotent: re-applying an alias the level already owns succeeds without a
    second row. Refuses, naming the incumbent, when another level owns the key —
    silently overwriting would move every existing user on that title.

    ``source`` records provenance on the row and defaults to the editorial path
    that has always been this function's only caller. Role synthesis passes
    ``'llm_synthesis'`` so that its alias rows are distinguishable from an
    approved editorial proposal, while still going through the incumbent-owner
    refusal below rather than inserting behind its back.
    """
    key = normalize_role_token(alias)
    if not key:
        return AliasApplyResult(False, "", level_id, reason="alias normalizes to nothing")

    level_exists = await conn.fetchval(
        "SELECT 1 FROM role_levels WHERE level_id = $1", level_id
    )
    if not level_exists:
        return AliasApplyResult(False, key, level_id, reason="unknown level_id")

    owner = await conn.fetchval(
        "SELECT level_id FROM role_aliases WHERE alias_normalized = $1 ORDER BY level_id LIMIT 1",
        key,
    )
    if owner and str(owner) != level_id:
        log.warning(
            "taxonomy alias refused key=%s requested=%s owned_by=%s", key, level_id, owner
        )
        return AliasApplyResult(
            False, key, level_id, collided_with=str(owner), reason="alias already claimed"
        )

    await conn.execute(
        """
        INSERT INTO role_aliases (level_id, alias, alias_normalized, source)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (level_id, alias_normalized) DO NOTHING
        """,
        level_id,
        alias.strip(),
        key,
        source,
    )
    # Same call, not a later restart.
    invalidate_taxonomy_cache()
    log.info("taxonomy alias applied key=%s level_id=%s", key, level_id)
    return AliasApplyResult(True, key, level_id)
