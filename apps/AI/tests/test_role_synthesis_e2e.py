"""Answerability: a synthesized role must produce a question *and* accept an answer.

This exists for one failure mode, and it is the nastiest one in the design: the
questionnaire looks perfect, renders a real question, and then throws on the
user's very first answer, because ``user_skills.skill_key`` references
``skills(key)`` (``infra/sql/009_profile_role_resolution.sql`` line 25) and the
synthesized keys were never inserted into ``skills``. Everything upstream of the
answer would pass review.

The plan's T16 asks for the whole loop -- synthesize, ``/baseline/next``,
``/baseline/answer``, then assert a ``user_skills`` row exists. Half of that loop
lives in the Node backend, which this test process cannot drive: those are
different services on different ports, and the dev database is unreachable from
here. So T16's own fallback is what is implemented, and deliberately not the weak
half of it:

* the AI side asserts the ``skills`` rows exist and are ``verified = false``, and
* it then performs the exact insert ``submitAnswer`` performs -- a ``user_skills``
  row keyed by a synthesized skill -- against the real schema with the real
  foreign keys, which is the assertion the task says not to drop;
* with a **negative control** proving the same insert fails when the ``skills``
  write is skipped. Without that control this file would pass against a writer
  that never wrote row 3 at all, which is precisely the bug it is here to catch.

What is NOT covered here, and is listed in the final report: the HTTP round trip
through the backend's ``/baseline/next`` and ``/baseline/answer`` handlers, and
the manual dev run of the Legal profile from
``my_docs/docs/trajectory-test-examples.md``.
"""

from __future__ import annotations

import json
import os
from typing import Any, List

import pytest

from app.services.taxonomy import role_synthesis
from app.services.taxonomy.loader import (
    load_taxonomy_from_json,
    load_taxonomy_from_postgres,
    lookup_level,
)
from app.services.taxonomy.role_level_skills_loader import (
    get_level_skill_expectations,
    load_role_level_skills_from_json,
    load_role_level_skills_from_postgres,
)
from app.services.taxonomy.synthesis_schemas import SynthesizedLevel
from app.services.taxonomy.synthetic_level_writer import write_synthetic_level

LEGAL_TITLE = "Junior Legal Associate"
# Keys the synthesis returns that the curated catalog does not have. These are
# the ones that would blow up the first answer.
NOVEL_KEYS = ("contract_drafting", "legal_research")


def _legal_payload() -> dict[str, Any]:
    keys = [
        "communication",
        "critical_thinking",
        "collaboration",
        "contract_drafting",
        "legal_research",
    ]
    return {
        "canonical_title": LEGAL_TITLE,
        "function_slug": "legal",
        "industry": "Legal Services",
        "ordinal_hint": 1,
        "skills": [
            {
                "skill_key": key,
                "label": key.replace("_", " ").title(),
                "importance": "core" if i < 3 else "nice_to_have",
                "min_proficiency": 1,
            }
            for i, key in enumerate(keys)
        ],
        "rationale": "Entry-level associate; drafting and research under supervision.",
    }


class LegalProvider:
    def __init__(self) -> None:
        self.calls = 0

    async def complete(self, _messages: List[dict], **_kwargs: object) -> str:
        self.calls += 1
        return json.dumps(_legal_payload())


async def _open_connection() -> Any:
    dsn = os.environ.get("ROLE_SYNTHESIS_TEST_DSN", "").strip()
    if not dsn:
        pytest.skip("ROLE_SYNTHESIS_TEST_DSN not set; see tests/test_role_synthesis.py")
    import asyncpg

    try:
        return await asyncpg.connect(dsn, timeout=5)
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"scratch Postgres unreachable: {type(exc).__name__}")


# The three catalog keys the payload reuses. A real database has these as
# verified rows, and seeding them is what makes NOVEL_KEYS mean "novel" rather
# than "everything, because the scratch catalog is empty".
SEEDED_CATALOG_KEYS = ("communication", "critical_thinking", "collaboration")


async def _clean(conn: Any) -> None:
    await conn.execute("DELETE FROM user_skills")
    await conn.execute("DELETE FROM role_level_synthesis")
    await conn.execute("DELETE FROM role_aliases WHERE source = 'llm_synthesis'")
    await conn.execute("DELETE FROM role_level_skills WHERE source = 'llm_synthesis'")
    await conn.execute("DELETE FROM role_levels WHERE is_synthetic")
    await conn.execute("DELETE FROM role_tracks WHERE is_synthetic")
    await conn.execute("DELETE FROM skills WHERE verified = false")
    await conn.execute("DELETE FROM skills WHERE key = ANY($1::text[])", list(SEEDED_CATALOG_KEYS))


async def _seed_catalog(conn: Any) -> None:
    for key in SEEDED_CATALOG_KEYS:
        await conn.execute(
            """
            INSERT INTO skills (key, label, category, verified)
            VALUES ($1, $2, 'core', true)
            ON CONFLICT (key) DO NOTHING
            """,
            key,
            key.replace("_", " ").title(),
        )


@pytest.fixture
async def db() -> Any:
    conn = await _open_connection()
    await _clean(conn)
    await _seed_catalog(conn)
    try:
        yield conn
    finally:
        await _clean(conn)
        await conn.close()
        # The synthesis path invalidates and reloads the loader caches from
        # Postgres; put the JSON catalog back for the rest of the suite.
        load_taxonomy_from_json()
        load_role_level_skills_from_json()


@pytest.fixture
async def user_id(db: Any) -> Any:
    uid = await db.fetchval("INSERT INTO users (id) VALUES (gen_random_uuid()) RETURNING id")
    try:
        yield uid
    finally:
        await db.execute("DELETE FROM user_skills WHERE user_id = $1", uid)
        await db.execute("DELETE FROM users WHERE id = $1", uid)


async def _synthesize_legal(db: Any, user: Any) -> Any:
    """The real path: gate, provider, validation, then the six-row transaction."""
    from unittest.mock import patch

    provider = LegalProvider()
    settings = type(
        "S",
        (),
        {
            "role_synthesis_enabled": True,
            "role_synthesis_max_per_user_per_day": 3,
            "role_synthesis_max_per_day": 200,
            "llm_max_schema_reflect": 2,
            "llm_chat_provider": "mock",
            "ollama_chat_model": "x",
            "gemini_chat_model": "y",
        },
    )()
    with (
        patch.object(role_synthesis, "get_settings", return_value=settings),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        synthesized = await role_synthesis.synthesize_level(
            db,
            LEGAL_TITLE,
            industry="Legal",
            professional_function="Legal",
            years_experience=2,
            skill_keys=["communication"],
            user_id=str(user),
        )
    assert synthesized is not None, "synthesis failed; the rest of this test is meaningless"
    assert provider.calls == 1

    written = await write_synthetic_level(
        db, title=LEGAL_TITLE, synthesized=synthesized, user_id=str(user)
    )
    assert written is not None and written.created is True
    return written


@pytest.mark.asyncio
async def test_a_synthesized_legal_role_can_be_asked_about_and_answered(
    db: Any, user_id: Any
) -> None:
    written = await _synthesize_legal(db, user_id)

    # 1. The questionnaire's input exists: expectations for this level, loaded
    #    from Postgres the way the service loads them.
    assert await load_taxonomy_from_postgres(db) is True
    assert await load_role_level_skills_from_postgres(db) is True
    expectations = get_level_skill_expectations(written.level_id)
    assert len(expectations) == 5, "no expected skills means no question to ask"
    assert sum(1 for e in expectations if e.importance == "core") >= 3

    # 2. The level is reachable by the title the user typed.
    hit = lookup_level(LEGAL_TITLE)
    assert hit is not None and hit.level_id == written.level_id
    assert hit.is_synthetic is True

    # 3. Every synthesized key exists in `skills`, and the novel ones are
    #    verified=false -- valid on a profile, excluded from the catalog.
    rows = await db.fetch(
        "SELECT key, verified FROM skills WHERE key = ANY($1::text[])",
        [e.skill_key for e in expectations],
    )
    assert len(rows) == 5, "a synthesized key is missing from skills"
    novel = {r["key"]: r["verified"] for r in rows if r["key"] in NOVEL_KEYS}
    assert novel == {key: False for key in NOVEL_KEYS}

    # 4. The answer itself: exactly the insert submitAnswer performs, against
    #    the real user_skills FKs. This is the assertion T16 exists for.
    for expectation in expectations:
        await db.execute(
            """
            INSERT INTO user_skills (user_id, skill_key, proficiency, source)
            VALUES ($1, $2, $3, 'baseline')
            ON CONFLICT (user_id, skill_key) DO UPDATE SET proficiency = EXCLUDED.proficiency
            """,
            user_id,
            expectation.skill_key,
            2,
        )

    saved = await db.fetch(
        "SELECT skill_key, proficiency FROM user_skills WHERE user_id = $1 ORDER BY skill_key",
        user_id,
    )
    assert len(saved) == 5
    assert {r["skill_key"] for r in saved} >= set(NOVEL_KEYS), (
        "the synthetic keys did not survive the answer"
    )
    assert all(r["proficiency"] == 2 for r in saved)


@pytest.mark.asyncio
async def test_the_answer_would_fail_without_the_skills_write(db: Any, user_id: Any) -> None:
    """Negative control: prove the assertion above can actually fail.

    Without this, the test above would pass against a writer that never wrote
    the `skills` rows at all -- the exact bug it is meant to catch. Here the
    synthesized keys are deliberately absent, and the answer insert must be
    refused by the foreign key.
    """
    import asyncpg

    absent_key = "contract_drafting_never_written"
    exists = await db.fetchval("SELECT 1 FROM skills WHERE key = $1", absent_key)
    assert not exists, "precondition: this key must not be in the catalog"

    with pytest.raises(asyncpg.exceptions.ForeignKeyViolationError):
        await db.execute(
            "INSERT INTO user_skills (user_id, skill_key, proficiency) VALUES ($1, $2, 2)",
            user_id,
            absent_key,
        )


@pytest.mark.asyncio
async def test_a_synthesized_level_can_be_referenced_by_a_profile(db: Any, user_id: Any) -> None:
    """`profiles.resolved_current_level_id` references role_levels with no cascade.

    So persisting the resolved leg must work for a synthetic level exactly as it
    does for a curated one -- and this is also the reference that makes T20's
    reject path necessary.
    """
    written = await _synthesize_legal(db, user_id)

    profile_id = await db.fetchval(
        """
        INSERT INTO profiles (user_id, resolved_current_level_id, role_resolution_meta)
        VALUES ($1, $2, $3::jsonb)
        RETURNING user_id
        """,
        user_id,
        written.level_id,
        json.dumps(
            {
                "current": {
                    "levelId": written.level_id,
                    "trackId": written.track_id,
                    "method": "llm_synthesized",
                    "confidence": "low",
                }
            }
        ),
    )
    try:
        stored = await db.fetchrow(
            "SELECT resolved_current_level_id, role_resolution_meta FROM profiles WHERE user_id = $1",
            profile_id,
        )
        assert stored["resolved_current_level_id"] == written.level_id
        meta = json.loads(stored["role_resolution_meta"])
        assert meta["current"]["method"] == "llm_synthesized"

        # And the FK really is enforced, which is why T20 has to null this
        # column before a reject can delete the level.
        import asyncpg

        with pytest.raises(asyncpg.exceptions.ForeignKeyViolationError):
            await db.execute("DELETE FROM role_levels WHERE level_id = $1", written.level_id)
    finally:
        await db.execute("DELETE FROM profiles WHERE user_id = $1", profile_id)


# ---------------------------------------------------------------------------
# The database contract the backend's reject path depends on (T19/T20).
#
# That path lives in TypeScript and its own tests run against a fake drizzle
# client, which cannot tell you whether the *database* permits the sequence --
# a fake will happily accept a delete that Postgres refuses. These assert the
# real schema's behaviour, so the TS implementation is checked against
# something other than its own stub.
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_the_reject_sequence_succeeds_against_the_real_schema(
    db: Any, user_id: Any
) -> None:
    """Null both legs, drop the meta key, then delete. In that order.

    `profiles_resolved_current_level_id_fkey` and its target-leg twin both have
    no cascade, so the delete is refused while either column still points at the
    level. The backend nulls them inside the same transaction; this proves the
    database actually allows that and that the delete then goes through.
    """
    written = await _synthesize_legal(db, user_id)

    profile_id = await db.fetchval(
        """
        INSERT INTO profiles (user_id, resolved_current_level_id,
                              resolved_target_level_id,
                              questionnaire_target_level_id, role_resolution_meta)
        VALUES ($1, $2, $2, $2, $3::jsonb)
        RETURNING user_id
        """,
        user_id,
        written.level_id,
        json.dumps(
            {
                "current": {"levelId": written.level_id, "method": "llm_synthesized"},
                "target": {"levelId": written.level_id, "method": "llm_synthesized"},
                "questionnaireTarget": {
                    "levelId": written.level_id,
                    "method": "llm_synthesized",
                },
            }
        ),
    )

    async with db.transaction():
        # Audit first: the provenance row is about to disappear (see the cascade
        # test below), so a status write after the delete would land nowhere.
        await db.execute(
            """
            UPDATE role_level_synthesis
            SET status = 'rejected', reviewed_at = now()
            WHERE level_id = $1
            """,
            written.level_id,
        )
        cleared = await db.fetch(
            """
            UPDATE profiles
            SET resolved_current_level_id = NULL,
                resolved_target_level_id = NULL,
                -- The phase-3 column too -- but note this line is NOT what
                -- clears it. Its FK is ON DELETE SET NULL, so the database
                -- clears it either way, and deleting this line leaves this test
                -- passing (verified). Unlike the two columns above, whose FKs
                -- have no cascade and genuinely block the delete until nulled.
                -- It is nulled explicitly anyway, for two reasons: the count
                -- returned to the reviewer should be the real number of affected
                -- profiles rather than an undercount, and the behaviour should
                -- not silently depend on which FK action a future migration
                -- happens to pick. The FK action itself is pinned by
                -- test_the_questionnaire_target_fk_clears_rather_than_blocks.
                questionnaire_target_level_id = NULL,
                role_resolution_meta = (role_resolution_meta - 'current') - 'target'
                                       - 'questionnaireTarget'
            WHERE resolved_current_level_id = $1
               OR resolved_target_level_id = $1
               OR questionnaire_target_level_id = $1
            RETURNING user_id
            """,
            written.level_id,
        )
        assert len(cleared) == 1
        await db.execute("DELETE FROM role_levels WHERE level_id = $1", written.level_id)

    row = await db.fetchrow(
        """
        SELECT resolved_current_level_id, resolved_target_level_id,
               questionnaire_target_level_id, role_resolution_meta
        FROM profiles WHERE user_id = $1
        """,
        profile_id,
    )
    assert row["resolved_current_level_id"] is None
    assert row["resolved_target_level_id"] is None
    assert row["questionnaire_target_level_id"] is None
    meta = json.loads(row["role_resolution_meta"])
    assert "current" not in meta and "target" not in meta, meta
    assert "questionnaireTarget" not in meta, meta

    assert await db.fetchval(
        "SELECT count(*) FROM role_levels WHERE level_id = $1", written.level_id
    ) == 0

    await db.execute("DELETE FROM profiles WHERE user_id = $1", profile_id)


@pytest.mark.asyncio
async def test_deleting_the_level_cascades_the_provenance_row_away(
    db: Any, user_id: Any
) -> None:
    """Which is why `status='rejected'` cannot be the lasting audit record.

    `011` declares `role_level_synthesis.level_id REFERENCES role_levels(level_id)
    ON DELETE CASCADE`, so the plan's claim that
    `role_level_synthesis.status` is "always the source of truth for what a human
    decided" does not survive a reject -- the row is gone. Recorded here so the
    next person does not go looking for a rejected row that cannot exist.
    """
    written = await _synthesize_legal(db, user_id)
    assert await db.fetchval("SELECT count(*) FROM role_level_synthesis") == 1

    await db.execute("DELETE FROM role_levels WHERE level_id = $1", written.level_id)

    assert await db.fetchval("SELECT count(*) FROM role_level_synthesis") == 0
    # The expectation rows go too, by 008's own cascade.
    assert (
        await db.fetchval(
            "SELECT count(*) FROM role_level_skills WHERE level_id = $1", written.level_id
        )
        == 0
    )
    # The invented skill catalog rows deliberately survive: other levels may
    # reference them, and user_skills rows certainly may.
    assert await db.fetchval("SELECT count(*) FROM skills WHERE verified = false") == 2


@pytest.mark.asyncio
async def test_deleting_a_referenced_level_without_clearing_profiles_is_refused(
    db: Any, user_id: Any
) -> None:
    """The negative control for the reject sequence.

    If this ever stops raising, the FK has been weakened and T20's whole reason
    for existing is gone -- so is the guarantee that no profile is left pointing
    at a deleted level.
    """
    import asyncpg

    written = await _synthesize_legal(db, user_id)
    profile_id = await db.fetchval(
        """
        INSERT INTO profiles (user_id, resolved_current_level_id)
        VALUES ($1, $2) RETURNING user_id
        """,
        user_id,
        written.level_id,
    )
    try:
        with pytest.raises(asyncpg.exceptions.ForeignKeyViolationError):
            await db.execute("DELETE FROM role_levels WHERE level_id = $1", written.level_id)
    finally:
        await db.execute("DELETE FROM profiles WHERE user_id = $1", profile_id)


@pytest.mark.asyncio
async def test_the_questionnaire_target_fk_clears_rather_than_blocks(
    db: Any, user_id: Any
) -> None:
    """`questionnaire_target_level_id` must not be able to block a reject.

    The other two level references have no cascade, so the editorial reject path
    has to null them by hand before deleting. This third one is deliberately
    `ON DELETE SET NULL` instead: a rejected level must not become undeletable
    because somebody's *questionnaire* pointed at it, and the profile must
    survive with the reference cleared.

    So this test is about the FK action, not about the application code. Change
    the migration to `NO ACTION` and the delete below raises instead.
    """
    import asyncpg

    written = await _synthesize_legal(db, user_id)
    await db.execute(
        """
        INSERT INTO profiles (user_id, questionnaire_target_level_id)
        VALUES ($1, $2)
        ON CONFLICT (user_id) DO UPDATE SET questionnaire_target_level_id = $2
        """,
        user_id,
        written.level_id,
    )
    try:
        assert (
            await db.fetchval(
                "SELECT questionnaire_target_level_id FROM profiles WHERE user_id = $1",
                user_id,
            )
            == written.level_id
        )

        # No pre-nulling, on purpose: this is the database's job here.
        await db.execute("DELETE FROM role_levels WHERE level_id = $1", written.level_id)

        row = await db.fetchrow(
            "SELECT questionnaire_target_level_id FROM profiles WHERE user_id = $1",
            user_id,
        )
        assert row is not None, "the profile was deleted along with the level"
        assert row["questionnaire_target_level_id"] is None
    finally:
        await db.execute("DELETE FROM profiles WHERE user_id = $1", user_id)
