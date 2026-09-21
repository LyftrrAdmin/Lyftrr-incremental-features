"""Synthesis core: the output contract, the sanitation gate, and the LLM stage.

Split by ``-k`` selector so the plan's per-task verify lines work:
``-k schema`` (T7), ``-k gate`` (T8), the rest T9, plus ``-k "events or cap"``
for T15 and ``-k "transaction or idempoten or concurren"`` for T10.

Every test here uses a scripted fake provider. Nothing in this file makes a
network call, and the provider's call count is asserted wherever "no LLM call"
is part of the contract -- "it probably didn't call out" is not a verification.
"""

from __future__ import annotations

import logging
from types import SimpleNamespace
from typing import Any, Dict, List
from unittest.mock import patch

import pytest
from pydantic import ValidationError

from app.services.taxonomy import role_synthesis
from app.services.taxonomy import title_gate
from app.services.taxonomy.role_synthesis import synthesize_level
from app.services.taxonomy.synthesis_schemas import SynthesizedLevel
from app.services.taxonomy.title_gate import check_title

# ---------------------------------------------------------------------------
# Fakes
# ---------------------------------------------------------------------------


class ScriptedChatProvider:
    """Returns queued responses in order and counts calls.

    A queue shorter than the number of attempts raises, so a test that expects
    two attempts cannot silently pass on three.
    """

    def __init__(self, responses: List[str]) -> None:
        self.responses = list(responses)
        self.calls: List[List[dict]] = []

    async def complete(self, messages: List[dict], **_kwargs: object) -> str:
        self.calls.append(messages)
        if not self.responses:
            raise AssertionError(f"provider called {len(self.calls)} times, script exhausted")
        return self.responses.pop(0)

    @property
    def call_count(self) -> int:
        return len(self.calls)


class ExplodingChatProvider:
    def __init__(self) -> None:
        self.call_count = 0

    async def complete(self, _messages: List[dict], **_kwargs: object) -> str:
        self.call_count += 1
        raise RuntimeError("provider exploded")


class CapConn:
    """Just enough asyncpg surface for the cap queries."""

    def __init__(self, *, global_today: int = 0, user_today: int = 0, raises: bool = False) -> None:
        self.global_today = global_today
        self.user_today = user_today
        self.raises = raises

    async def fetchval(self, sql: str, *_args: Any) -> Any:
        if self.raises:
            raise RuntimeError("database unavailable")
        if "synthesized_by" in sql:
            return self.user_today
        return self.global_today


def _settings(**overrides: Any) -> SimpleNamespace:
    """Exactly the fields role_synthesis reads, so a typo cannot pass silently."""
    base = dict(
        role_synthesis_enabled=True,
        role_synthesis_max_per_user_per_day=3,
        role_synthesis_max_per_day=200,
        role_synthesis_timeout_seconds=8.0,
        role_synthesis_prompt_version="v1",
        llm_max_schema_reflect=2,
        llm_chat_provider="mock",
        ollama_chat_model="llama3.2",
        gemini_chat_model="gemini-2.5-flash",
    )
    base.update(overrides)
    return SimpleNamespace(**base)


# ---------------------------------------------------------------------------
# Payload builders
# ---------------------------------------------------------------------------


def _skill(key: str, importance: str = "core", min_proficiency: int = 1) -> Dict[str, Any]:
    return {
        "skill_key": key,
        "label": key.replace("_", " ").title(),
        "importance": importance,
        "min_proficiency": min_proficiency,
    }


def valid_payload(**overrides: Any) -> Dict[str, Any]:
    payload: Dict[str, Any] = {
        "canonical_title": "Junior Legal Associate",
        "function_slug": "legal",
        "industry": "Legal Services",
        "ordinal_hint": 1,
        "skills": [
            _skill("communication"),
            _skill("critical_thinking"),
            _skill("collaboration"),
            _skill("contract_drafting", "nice_to_have"),
            _skill("legal_research", "nice_to_have"),
        ],
        "rationale": "Entry-level associate; drafting and research under supervision.",
    }
    payload.update(overrides)
    return payload


def valid_json(**overrides: Any) -> str:
    import json

    return json.dumps(valid_payload(**overrides))


# ---------------------------------------------------------------------------
# T7 -- the output contract (-k schema)
# ---------------------------------------------------------------------------


def test_schema_accepts_a_well_formed_level() -> None:
    level = SynthesizedLevel.model_validate(valid_payload())
    assert level.canonical_title == "Junior Legal Associate"
    assert level.function_slug == "legal"
    assert len(level.skills) == 5
    assert level.skill_keys[0] == "communication"


@pytest.mark.parametrize(
    "overrides,expected",
    [
        pytest.param({"skills": [_skill(f"skill_{i}") for i in range(4)]}, "5-8 skills", id="schema_four_skills"),
        pytest.param({"skills": [_skill(f"skill_{i}") for i in range(9)]}, "5-8 skills", id="schema_nine_skills"),
        pytest.param(
            {
                "skills": [
                    _skill("communication"),
                    _skill("collaboration"),
                    _skill("critical_thinking", "nice_to_have"),
                    _skill("adaptability", "nice_to_have"),
                    _skill("creativity", "nice_to_have"),
                ]
            },
            "at least 3 core",
            id="schema_two_core",
        ),
        pytest.param(
            {
                "skills": [
                    _skill("communication"),
                    _skill("communication"),
                    _skill("collaboration"),
                    _skill("critical_thinking"),
                    _skill("adaptability"),
                ]
            },
            "duplicate skill_key",
            id="schema_duplicate_key",
        ),
        pytest.param(
            {"skills": [_skill("communication", "core", 4)] + [_skill(f"skill_{i}") for i in range(4)]},
            "outside 0..3",
            id="schema_min_proficiency_four",
        ),
        pytest.param(
            {"skills": [_skill("Contract Drafting")] + [_skill(f"skill_{i}") for i in range(4)]},
            "skill_key",
            id="schema_bad_skill_key",
        ),
        pytest.param({"canonical_title": "L" * 81}, "longer than 80", id="schema_title_81_chars"),
        pytest.param({"function_slug": "Legal Ops"}, "function_slug", id="schema_bad_function_slug"),
        # The band is 1-8 since prompt v2; 6 (director) is now a legal value,
        # so the out-of-range cases move to 9 and 0.
        pytest.param({"seniority_rank": 9}, "outside 1..8", id="schema_seniority_nine"),
        pytest.param({"seniority_rank": 0}, "outside 1..8", id="schema_seniority_zero"),
        pytest.param({"canonical_title": "   "}, "must not be empty", id="schema_blank_title"),
    ],
)
def test_schema_rejects_rather_than_repairs(overrides: Dict[str, Any], expected: str) -> None:
    """Each rule fails the synthesis. None of them silently fixes the payload."""
    with pytest.raises(ValidationError) as excinfo:
        SynthesizedLevel.model_validate(valid_payload(**overrides))
    assert expected in str(excinfo.value)


def test_schema_bounds_match_the_database_constraints() -> None:
    """min_proficiency 0 and 3 are both legal, because the CHECK is BETWEEN 0 AND 3."""
    for proficiency in (0, 1, 2, 3):
        level = SynthesizedLevel.model_validate(
            valid_payload(
                skills=[_skill("communication", "core", proficiency)]
                + [_skill(f"skill_{i}") for i in range(4)]
            )
        )
        assert level.skills[0].min_proficiency == proficiency


# ---------------------------------------------------------------------------
# T8 -- the sanitation gate (-k gate)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "title,reason",
    [
        pytest.param("Senior Wizard at [Employer] 🚀", title_gate.REASON_DISALLOWED_CHARS, id="gate_emoji_and_brackets"),
        pytest.param("a", title_gate.REASON_TOO_SHORT, id="gate_single_character"),
        pytest.param("me@example.com", title_gate.REASON_CONTACT_DETAIL, id="gate_email"),
        pytest.param("Level 4 5 6 7", title_gate.REASON_DIGIT_HEAVY, id="gate_digit_heavy"),
        pytest.param("", title_gate.REASON_EMPTY, id="gate_empty"),
        pytest.param("   ", title_gate.REASON_EMPTY, id="gate_whitespace_only"),
        pytest.param("L" * 81, title_gate.REASON_TOO_LONG, id="gate_too_long"),
        pytest.param(
            "Senior Staff Principal Distinguished Lead Engineer Of Everything Here",
            title_gate.REASON_TOO_MANY_TOKENS,
            id="gate_too_many_tokens",
        ),
        pytest.param("https://example.com/jobs", title_gate.REASON_CONTACT_DETAIL, id="gate_url"),
        pytest.param("www.example.com", title_gate.REASON_CONTACT_DETAIL, id="gate_bare_www"),
        pytest.param("- / .", title_gate.REASON_NORMALIZES_TO_NOTHING, id="gate_punctuation_only"),
        pytest.param("Engineer @ Acme", title_gate.REASON_CONTACT_DETAIL, id="gate_at_sign"),
        pytest.param("Инженер", title_gate.REASON_DISALLOWED_CHARS, id="gate_non_latin"),
    ],
)
def test_gate_rejects_with_a_distinct_reason(title: str, reason: str) -> None:
    result = check_title(title)
    assert result.allowed is False
    assert result.reason == reason
    assert not result  # __bool__ tracks `allowed`


@pytest.mark.parametrize(
    "title",
    [
        "Junior Legal Associate",
        "Legal Ops Associate",
        "SDE-1",
        "VP Finance & Strategy",
        "Analyst (Risk)",
        "Engineer/Architect",
        "Level 3 Support Engineer",
    ],
)
def test_gate_allows_real_titles(title: str) -> None:
    result = check_title(title)
    assert result.allowed is True, f"{title!r} rejected: {result.reason}"
    assert result.reason is None
    assert result.normalized_key


def test_gate_rejects_a_bare_level_designator() -> None:
    """"L5" is 50% digits, so the digit-heavy rule rejects it -- and should.

    A bare level designator names no function, so there is nothing to synthesize
    a skill set *from*; a model asked to would invent one. It also never reaches
    synthesis in practice, because "L3"/"L5" are already curated SDE aliases and
    resolve on tier 1. Recorded as a test rather than left as a surprise.
    """
    result = check_title("L5")
    assert result.allowed is False
    assert result.reason == title_gate.REASON_DIGIT_HEAVY


def test_gate_reasons_are_all_distinct() -> None:
    """The reasons are aggregated on in production, so collisions hide causes."""
    reasons = [
        value
        for name, value in vars(title_gate).items()
        if name.startswith("REASON_") and isinstance(value, str)
    ]
    assert len(reasons) == len(set(reasons))


@pytest.mark.asyncio
async def test_gate_rejection_makes_no_llm_call() -> None:
    """The gate runs before the provider, so a rejected title costs nothing."""
    provider = ScriptedChatProvider([valid_json()])
    conn = CapConn()
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        result = await synthesize_level(
            conn, "Senior Wizard at [Employer] 🚀", user_id="11111111-1111-1111-1111-111111111111"
        )
    assert result is None
    assert provider.call_count == 0


@pytest.mark.asyncio
async def test_gate_also_applies_to_the_models_own_title() -> None:
    """An employer name that slips the input gate must not become a shared row."""
    provider = ScriptedChatProvider(
        [valid_json(canonical_title="Legal Associate at Acme Corp (careers@acme.com)")] * 3
    )
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        result = await synthesize_level(CapConn(), "Junior Legal Associate")
    assert result is None


# ---------------------------------------------------------------------------
# T9 -- the LLM stage
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_first_attempt_valid_returns_the_level_with_one_call() -> None:
    provider = ScriptedChatProvider([valid_json()])
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        level = await synthesize_level(
            CapConn(),
            "Junior Legal Associate",
            industry="Legal",
            professional_function="Legal",
            years_experience=2,
            skill_keys=["communication"],
        )
    assert level is not None
    assert level.function_slug == "legal"
    assert provider.call_count == 1


@pytest.mark.asyncio
async def test_invalid_then_valid_retries_exactly_once() -> None:
    """The reflection loop, and the validation errors fed back as a user message."""
    provider = ScriptedChatProvider(['{"canonical_title": "Nope"}', valid_json()])
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        level = await synthesize_level(CapConn(), "Junior Legal Associate")
    assert level is not None
    assert provider.call_count == 2
    retry_messages = provider.calls[1]
    assert any("Fix these validation errors" in str(m.get("content")) for m in retry_messages)


@pytest.mark.asyncio
async def test_always_invalid_returns_none_after_the_call_budget() -> None:
    """Budget is 1 + llm_max_schema_reflect. No fallback level is ever invented."""
    provider = ScriptedChatProvider(['{"canonical_title": "Nope"}'] * 3)
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        level = await synthesize_level(CapConn(), "Junior Legal Associate")
    assert level is None
    assert provider.call_count == 3


@pytest.mark.asyncio
async def test_unparseable_text_is_a_failure_not_a_crash() -> None:
    provider = ScriptedChatProvider(["I'm sorry, I can't help with that."] * 3)
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        level = await synthesize_level(CapConn(), "Junior Legal Associate")
    assert level is None
    assert provider.call_count == 3


@pytest.mark.asyncio
async def test_provider_exception_returns_none_and_does_not_escape() -> None:
    provider = ExplodingChatProvider()
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        level = await synthesize_level(CapConn(), "Junior Legal Associate")
    assert level is None
    assert provider.call_count == 1


@pytest.mark.asyncio
async def test_flag_off_makes_no_call_at_all() -> None:
    provider = ScriptedChatProvider([valid_json()])
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings(role_synthesis_enabled=False)),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        level = await synthesize_level(CapConn(), "Junior Legal Associate")
    assert level is None
    assert provider.call_count == 0


@pytest.mark.asyncio
async def test_a_function_the_curated_taxonomy_already_covers_is_refused() -> None:
    """A synthesized "engineering" role means the resolver missed one -- alert, don't paper over."""
    provider = ScriptedChatProvider([valid_json(function_slug="engineering")] * 3)
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        level = await synthesize_level(CapConn(), "Junior Legal Associate")
    assert level is None


@pytest.mark.asyncio
async def test_the_prompt_carries_only_the_permitted_fields() -> None:
    """No user id, no email, no target role, no free-text skill labels."""
    provider = ScriptedChatProvider([valid_json()])
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        await synthesize_level(
            CapConn(),
            "Junior Legal Associate",
            industry="Legal",
            professional_function="Legal",
            years_experience=7,
            skill_keys=["communication"],
            user_id="deadbeef-0000-0000-0000-000000000000",
        )

    sent = "\n".join(str(m.get("content")) for m in provider.calls[0])
    assert "Junior Legal Associate" in sent
    assert "Experience band: 6-9" in sent  # a band, not the number 7
    assert "deadbeef" not in sent
    assert "@" not in sent.split("Known skill catalog")[0]
    # The catalog is included, which is what keeps synthesized keys reusable.
    assert "communication" in sent


@pytest.mark.parametrize(
    "years,band",
    [(None, "unknown"), (-1, "unknown"), (0, "0-2"), (2, "0-2"), (3, "3-5"), (5, "3-5"), (6, "6-9"), (9, "6-9"), (10, "10-14"), (14, "10-14"), (15, "15+"), (30, "15+")],
)
def test_experience_band_covers_the_whole_scale(years: int | None, band: str) -> None:
    assert role_synthesis._experience_band(years) == band


# ---------------------------------------------------------------------------
# T15 -- observability and caps (-k "events or cap")
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_cap_per_user_blocks_before_any_llm_call() -> None:
    provider = ScriptedChatProvider([valid_json()])
    conn = CapConn(global_today=5, user_today=3)
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        level = await synthesize_level(
            conn, "Junior Legal Associate", user_id="11111111-1111-1111-1111-111111111111"
        )
    assert level is None
    assert provider.call_count == 0


@pytest.mark.asyncio
async def test_cap_global_blocks_before_any_llm_call() -> None:
    provider = ScriptedChatProvider([valid_json()])
    conn = CapConn(global_today=200, user_today=0)
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        level = await synthesize_level(
            conn, "Junior Legal Associate", user_id="11111111-1111-1111-1111-111111111111"
        )
    assert level is None
    assert provider.call_count == 0


@pytest.mark.asyncio
async def test_the_two_caps_report_distinct_reasons(caplog: pytest.LogCaptureFixture) -> None:
    with patch.object(role_synthesis, "get_settings", return_value=_settings()):
        user_reason = await role_synthesis.check_synthesis_caps(
            CapConn(user_today=3), user_id="11111111-1111-1111-1111-111111111111"
        )
        global_reason = await role_synthesis.check_synthesis_caps(
            CapConn(global_today=200), user_id="11111111-1111-1111-1111-111111111111"
        )
        none_reason = await role_synthesis.check_synthesis_caps(CapConn(), user_id=None)

    assert user_reason == role_synthesis.REASON_USER_CAP
    assert global_reason == role_synthesis.REASON_GLOBAL_CAP
    assert user_reason != global_reason
    assert none_reason is None


@pytest.mark.asyncio
async def test_an_unreadable_cap_count_fails_closed() -> None:
    """If the counts cannot be read, treat it as capped. The caps exist to bound cost."""
    provider = ScriptedChatProvider([valid_json()])
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        level = await synthesize_level(CapConn(raises=True), "Junior Legal Associate")
    assert level is None
    assert provider.call_count == 0


@pytest.mark.asyncio
async def test_events_never_carry_the_raw_title_above_debug(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Asserted on captured records, not read by eye."""
    raw_title = "Junior Legal Associate"
    provider = ScriptedChatProvider([valid_json()])
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
        caplog.at_level(logging.DEBUG, logger="app.taxonomy.role_synthesis"),
    ):
        level = await synthesize_level(CapConn(), raw_title, skill_keys=["communication"])

    assert level is not None
    above_debug = [r for r in caplog.records if r.levelno > logging.DEBUG]
    assert above_debug, "no events were emitted -- the assertion would be vacuous"
    offenders = [r.getMessage() for r in above_debug if raw_title in r.getMessage()]
    assert not offenders, offenders

    # The title is present at DEBUG, so it is still debuggable.
    debug_messages = [r.getMessage() for r in caplog.records if r.levelno == logging.DEBUG]
    assert any(raw_title in m for m in debug_messages)


@pytest.mark.asyncio
async def test_one_event_per_outcome(caplog: pytest.LogCaptureFixture) -> None:
    def events(records: Any) -> List[str]:
        import json

        out = []
        for record in records:
            try:
                out.append(json.loads(record.getMessage())["event"])
            except Exception:
                continue
        return out

    settings = _settings()

    # Success: started + completed, no failure, retries=0.
    caplog.clear()
    provider = ScriptedChatProvider([valid_json()])
    with (
        patch.object(role_synthesis, "get_settings", return_value=settings),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
        caplog.at_level(logging.INFO, logger="app.taxonomy.role_synthesis"),
    ):
        assert await synthesize_level(CapConn(), "Junior Legal Associate") is not None
    assert events(caplog.records).count("taxonomy.synthesis.started") == 1
    assert events(caplog.records).count("taxonomy.synthesis.completed") == 1
    assert "taxonomy.synthesis.failed" not in events(caplog.records)

    # Failure: started + failed, no completed.
    caplog.clear()
    with (
        patch.object(role_synthesis, "get_settings", return_value=settings),
        patch.object(role_synthesis, "get_chat_provider", return_value=ExplodingChatProvider()),
        caplog.at_level(logging.INFO, logger="app.taxonomy.role_synthesis"),
    ):
        assert await synthesize_level(CapConn(), "Junior Legal Associate") is None
    assert events(caplog.records).count("taxonomy.synthesis.started") == 1
    assert events(caplog.records).count("taxonomy.synthesis.failed") == 1
    assert "taxonomy.synthesis.completed" not in events(caplog.records)

    # Skip: skipped only -- nothing was ever started.
    caplog.clear()
    with (
        patch.object(role_synthesis, "get_settings", return_value=settings),
        patch.object(role_synthesis, "get_chat_provider", return_value=ScriptedChatProvider([])),
        caplog.at_level(logging.INFO, logger="app.taxonomy.role_synthesis"),
    ):
        assert await synthesize_level(CapConn(), "me@example.com") is None
    assert events(caplog.records).count("taxonomy.synthesis.skipped") == 1
    assert "taxonomy.synthesis.started" not in events(caplog.records)


@pytest.mark.asyncio
async def test_the_completed_event_reports_catalog_reuse(caplog: pytest.LogCaptureFixture) -> None:
    """Reuse is the metric that keeps the anchor cache and lifter matching alive."""
    import json

    provider = ScriptedChatProvider([valid_json()])
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
        caplog.at_level(logging.INFO, logger="app.taxonomy.role_synthesis"),
    ):
        await synthesize_level(CapConn(), "Junior Legal Associate")

    completed = [
        json.loads(r.getMessage())
        for r in caplog.records
        if '"taxonomy.synthesis.completed"' in r.getMessage()
    ]
    assert len(completed) == 1
    # 3 of the 5 payload keys are real catalog keys.
    assert completed[0]["catalog_reused"] == 3
    assert completed[0]["skill_count"] == 5
    assert completed[0]["retries"] == 0


# ---------------------------------------------------------------------------
# T10 -- the transaction (-k "transaction or idempoten or concurren")
#
# These run against a real Postgres, not a fake. "All six tables are empty after
# a forced failure" is a claim about transaction semantics, and a stub that
# records calls cannot test transaction semantics -- it would pass just as
# happily against code with no transaction at all.
#
# Opt in by exporting a DSN for a scratch database, which must have 006, 008,
# 009, 010 and 011 applied plus the Drizzle-owned tables the FKs need
# (users, skills, profiles, career_trajectories, trajectory_path_options):
#
#   docker run -d --name lyftrr_scratch_pg -e POSTGRES_PASSWORD=... \
#     -e POSTGRES_DB=lyftrr_scratch -p 55432:5432 postgres:16-alpine
#   export ROLE_SYNTHESIS_TEST_DSN=postgresql://postgres:...@127.0.0.1:55432/lyftrr_scratch
#
# Without the variable these skip rather than fail: no credential is baked into
# the repository, and a machine with no Docker still gets a green suite.
# ---------------------------------------------------------------------------

TEST_DSN_ENV = "ROLE_SYNTHESIS_TEST_DSN"

SIX_TABLE_COUNTS = (
    ("role_tracks", "SELECT count(*) FROM role_tracks WHERE is_synthetic"),
    ("role_levels", "SELECT count(*) FROM role_levels WHERE is_synthetic"),
    ("skills", "SELECT count(*) FROM skills WHERE verified = false"),
    (
        "role_level_skills",
        "SELECT count(*) FROM role_level_skills WHERE source = 'llm_synthesis'",
    ),
    ("role_aliases", "SELECT count(*) FROM role_aliases WHERE source = 'llm_synthesis'"),
    ("role_level_synthesis", "SELECT count(*) FROM role_level_synthesis"),
)


# Catalog keys the payload reuses. A real database has these as verified rows,
# so seeding them is what makes "only the novel keys are created" a real
# assertion rather than an artefact of an empty scratch catalog.
SEEDED_CATALOG_KEYS = ("communication", "critical_thinking", "collaboration")


async def _clean_synthetic(conn: Any) -> None:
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


async def _counts(conn: Any) -> Dict[str, int]:
    return {name: int(await conn.fetchval(sql) or 0) for name, sql in SIX_TABLE_COUNTS}


async def _open_connection() -> Any:
    import os

    dsn = os.environ.get(TEST_DSN_ENV, "").strip()
    if not dsn:
        pytest.skip(f"{TEST_DSN_ENV} not set; see the comment above for how to run these")
    import asyncpg

    try:
        return await asyncpg.connect(dsn, timeout=5)
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"scratch Postgres unreachable: {type(exc).__name__}")


@pytest.fixture
async def db() -> Any:
    conn = await _open_connection()
    await _clean_synthetic(conn)
    await _seed_catalog(conn)
    try:
        yield conn
    finally:
        await _clean_synthetic(conn)
        await conn.close()


def _level(**overrides: Any) -> SynthesizedLevel:
    return SynthesizedLevel.model_validate(valid_payload(**overrides))


@pytest.mark.asyncio
async def test_transaction_writes_all_six_rows(db: Any) -> None:
    from app.services.taxonomy.synthetic_level_writer import write_synthetic_level

    assert await _counts(db) == {name: 0 for name, _ in SIX_TABLE_COUNTS}

    written = await write_synthetic_level(
        db, title="Junior Legal Associate", synthesized=_level(), model="test/model"
    )
    assert written is not None
    assert written.created is True
    assert written.track_id == "synth_legal"
    assert written.level_id == "synth_legal.junior_legal_associate"
    assert written.ordinal == 1

    counts = await _counts(db)
    assert counts["role_tracks"] == 1
    assert counts["role_levels"] == 1
    assert counts["role_level_skills"] == 5
    assert counts["role_aliases"] == 1
    assert counts["role_level_synthesis"] == 1
    # communication / critical_thinking / collaboration are catalog keys already,
    # so only the two novel ones are created.
    assert counts["skills"] == 2

    row = await db.fetchrow(
        "SELECT alias, alias_normalized, source FROM role_aliases WHERE level_id = $1",
        written.level_id,
    )
    assert row["alias"] == "Junior Legal Associate"
    assert row["alias_normalized"] == "juniorlegalassociate"
    assert row["source"] == "llm_synthesis"

    provenance = await db.fetchrow("SELECT * FROM role_level_synthesis")
    assert provenance["normalized_title"] == "juniorlegalassociate"
    assert provenance["status"] == "active"
    assert provenance["model"] == "test/model"
    assert provenance["raw_title"] == "Junior Legal Associate"

    novel = await db.fetch("SELECT key, verified, category FROM skills WHERE verified = false")
    assert {r["key"] for r in novel} == {"contract_drafting", "legal_research"}
    assert all(r["category"] == "other" for r in novel)

    # The three catalog keys it reused are untouched -- still verified, still
    # their own category. ON CONFLICT DO NOTHING must not demote a curated skill.
    seeded = await db.fetch(
        "SELECT key, verified, category FROM skills WHERE key = ANY($1::text[])",
        list(SEEDED_CATALOG_KEYS),
    )
    assert len(seeded) == 3
    assert all(r["verified"] is True and r["category"] == "core" for r in seeded)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "step",
    ["_write_track", "_write_level", "_write_skills", "_write_level_skills", "_write_alias", "_write_provenance"],
)
async def test_transaction_rolls_back_completely_from_any_step(db: Any, step: str) -> None:
    """A forced failure at each of the six steps leaves zero rows in all six tables.

    Never repair a partial write: a role_levels row with no role_level_skills
    rows means `no_expected_skills` forever for that title.
    """
    from app.services.taxonomy import synthetic_level_writer as writer

    async def boom(*_args: Any, **_kwargs: Any) -> Any:
        raise RuntimeError(f"forced failure at {step}")

    with patch.object(writer, step, boom):
        with pytest.raises(RuntimeError, match="forced failure"):
            await writer.write_synthetic_level(
                db, title="Junior Legal Associate", synthesized=_level()
            )

    assert await _counts(db) == {name: 0 for name, _ in SIX_TABLE_COUNTS}, (
        f"rollback from {step} left rows behind"
    )


@pytest.mark.asyncio
async def test_idempotent_second_call_writes_nothing(db: Any) -> None:
    from app.services.taxonomy.synthetic_level_writer import write_synthetic_level

    first = await write_synthetic_level(
        db, title="Junior Legal Associate", synthesized=_level()
    )
    counts_after_first = await _counts(db)

    second = await write_synthetic_level(
        db,
        title="junior   legal associate",  # same normalized key, different spelling
        synthesized=_level(canonical_title="Something Else Entirely"),
    )

    assert first is not None and second is not None
    assert second.created is False
    assert second.level_id == first.level_id
    assert await _counts(db) == counts_after_first


@pytest.mark.asyncio
async def test_idempotence_rests_on_the_provenance_primary_key(db: Any) -> None:
    """role_aliases is unique on (level_id, alias_normalized), not on the title alone.

    So the alias table cannot be what prevents a duplicate -- proven by writing
    a second level for the same title directly and observing the database allow
    the alias while the provenance key refuses the duplicate.
    """
    from app.services.taxonomy.synthetic_level_writer import write_synthetic_level

    await write_synthetic_level(db, title="Junior Legal Associate", synthesized=_level())

    with pytest.raises(Exception):
        await db.execute(
            """
            INSERT INTO role_level_synthesis
                (normalized_title, level_id, raw_title, model, prompt_version)
            VALUES ('juniorlegalassociate', 'synth_legal.junior_legal_associate',
                    'x', 'm', 'v1')
            """
        )


@pytest.mark.asyncio
async def test_ordinal_is_allocated_not_derived_from_seniority(db: Any) -> None:
    """Two roles at the same seniority in one function must not collide.

    UNIQUE (track_id, ordinal) would reject the second if ordinal carried the
    seniority hint, and "both read as ordinal 1" is the common case.
    """
    from app.services.taxonomy.synthetic_level_writer import write_synthetic_level

    first = await write_synthetic_level(
        db,
        title="Junior Legal Associate",
        synthesized=_level(canonical_title="Junior Legal Associate", ordinal_hint=1),
    )
    second = await write_synthetic_level(
        db,
        title="Legal Analyst I",
        synthesized=_level(canonical_title="Legal Analyst I", ordinal_hint=1),
    )

    assert first is not None and second is not None
    assert (first.ordinal, second.ordinal) == (1, 2)
    assert first.track_id == second.track_id == "synth_legal"

    # The seniority hint is preserved where it belongs, not in `ordinal`.
    hints = await db.fetch(
        "SELECT raw_response->>'ordinal_hint' AS hint FROM role_level_synthesis ORDER BY level_id"
    )
    assert [r["hint"] for r in hints] == ["1", "1"]


@pytest.mark.asyncio
async def test_concurrent_writers_produce_one_level(db: Any) -> None:
    """Two requests for the same novel title, racing. The advisory lock serializes them."""
    import asyncio

    from app.services.taxonomy.synthetic_level_writer import write_synthetic_level

    conn_a = await _open_connection()
    conn_b = await _open_connection()
    try:
        results = await asyncio.gather(
            write_synthetic_level(conn_a, title="Junior Legal Associate", synthesized=_level()),
            write_synthetic_level(conn_b, title="Junior Legal Associate", synthesized=_level()),
        )
    finally:
        await conn_a.close()
        await conn_b.close()

    assert all(r is not None for r in results)
    # Exactly one of the two did the writing; the other took the cache-hit path.
    assert sorted(bool(r.created) for r in results) == [False, True]
    assert {r.level_id for r in results} == {"synth_legal.junior_legal_associate"}

    counts = await _counts(db)
    assert counts["role_levels"] == 1
    assert counts["role_level_synthesis"] == 1
    assert counts["role_aliases"] == 1


@pytest.mark.asyncio
async def test_a_title_a_curated_level_already_owns_keeps_the_incumbent(db: Any) -> None:
    """The alias is refused; the level and its expectations are still written.

    A refusal here is not a failure -- it means the title does not become a
    tier-1 cache entry, and the curated level keeps every user already on it.
    """
    from app.services.taxonomy.synthetic_level_writer import write_synthetic_level

    await db.execute(
        "INSERT INTO role_tracks (track_id, display_name) VALUES ('curated_t', 'Curated') "
        "ON CONFLICT DO NOTHING"
    )
    await db.execute(
        "INSERT INTO role_levels (level_id, track_id, ordinal, canonical_title) "
        "VALUES ('curated_t.x', 'curated_t', 1, 'Curated X') ON CONFLICT DO NOTHING"
    )
    await db.execute(
        "INSERT INTO role_aliases (level_id, alias, alias_normalized, source) "
        "VALUES ('curated_t.x', 'Junior Legal Associate', 'juniorlegalassociate', 'seed') "
        "ON CONFLICT DO NOTHING"
    )
    try:
        written = await write_synthetic_level(
            db, title="Junior Legal Associate", synthesized=_level()
        )
        assert written is not None and written.created is True

        owner = await db.fetchval(
            "SELECT level_id FROM role_aliases WHERE alias_normalized = 'juniorlegalassociate' "
            "ORDER BY level_id LIMIT 1"
        )
        assert owner == "curated_t.x", "the synthetic alias took the curated level's title"

        counts = await _counts(db)
        assert counts["role_levels"] == 1
        assert counts["role_level_skills"] == 5
        assert counts["role_aliases"] == 0  # refused, so no llm_synthesis alias row
        assert counts["role_level_synthesis"] == 1
    finally:
        await db.execute("DELETE FROM role_aliases WHERE level_id = 'curated_t.x'")
        await db.execute("DELETE FROM role_levels WHERE level_id = 'curated_t.x'")
        await db.execute("DELETE FROM role_tracks WHERE track_id = 'curated_t'")


@pytest.mark.asyncio
async def test_the_write_invalidates_both_caches(db: Any) -> None:
    """Rows that exist but are invisible to the loader are the same as no rows."""
    from app.services.taxonomy import loader
    from app.services.taxonomy import role_level_skills_loader as skills_loader
    from app.services.taxonomy.loader import load_taxonomy_from_json
    from app.services.taxonomy.role_level_skills_loader import load_role_level_skills_from_json
    from app.services.taxonomy.synthetic_level_writer import write_synthetic_level

    load_taxonomy_from_json()
    load_role_level_skills_from_json()
    assert loader._ALIAS_INDEX and skills_loader._LEVEL_SKILLS

    await write_synthetic_level(db, title="Junior Legal Associate", synthesized=_level())

    assert loader._TAXONOMY is None
    assert loader._ALIAS_INDEX == {}
    assert skills_loader._LEVEL_SKILLS == {}

    load_taxonomy_from_json()
    load_role_level_skills_from_json()


@pytest.mark.asyncio
async def test_a_title_that_normalizes_to_nothing_writes_nothing(db: Any) -> None:
    from app.services.taxonomy.synthetic_level_writer import write_synthetic_level

    assert await write_synthetic_level(db, title="- / .", synthesized=_level()) is None
    assert await _counts(db) == {name: 0 for name, _ in SIX_TABLE_COUNTS}


@pytest.mark.asyncio
async def test_attribution_is_recorded_for_a_real_user(db: Any) -> None:
    """synthesized_by is set when the user exists -- the per-user cap depends on it."""
    from app.services.taxonomy.synthetic_level_writer import write_synthetic_level

    user_id = await db.fetchval(
        "INSERT INTO users (id) VALUES (gen_random_uuid()) RETURNING id"
    )
    try:
        await write_synthetic_level(
            db, title="Junior Legal Associate", synthesized=_level(), user_id=str(user_id)
        )
        recorded = await db.fetchval("SELECT synthesized_by FROM role_level_synthesis")
        assert str(recorded) == str(user_id)
    finally:
        await db.execute("DELETE FROM role_level_synthesis")
        await db.execute("DELETE FROM users WHERE id = $1", user_id)


@pytest.mark.asyncio
async def test_an_unknown_user_id_writes_an_unattributed_row_rather_than_losing_it(
    db: Any,
) -> None:
    """synthesized_by references users(id), so a stale id would abort the transaction.

    Attribution exists for abuse tracking and the cap, not for anything
    user-facing, and the column is deliberately nullable -- so an unattributed
    row is the right degradation. Losing a synthesis that already cost an LLM
    call, over an audit column, is not.
    """
    from app.services.taxonomy.synthetic_level_writer import write_synthetic_level

    written = await write_synthetic_level(
        db,
        title="Junior Legal Associate",
        synthesized=_level(),
        user_id="11111111-1111-1111-1111-111111111111",
    )
    assert written is not None and written.created is True

    row = await db.fetchrow("SELECT synthesized_by FROM role_level_synthesis")
    assert row["synthesized_by"] is None
    counts = await _counts(db)
    assert counts["role_levels"] == 1
    assert counts["role_level_skills"] == 5


@pytest.mark.asyncio
async def test_a_malformed_user_id_also_degrades_instead_of_raising(db: Any) -> None:
    from app.services.taxonomy.synthetic_level_writer import write_synthetic_level

    written = await write_synthetic_level(
        db, title="Junior Legal Associate", synthesized=_level(), user_id="not-a-uuid"
    )
    assert written is not None and written.created is True
    assert await db.fetchval("SELECT synthesized_by FROM role_level_synthesis") is None


# ---------------------------------------------------------------------------
# Prompt regressions
#
# These pin defects found by running the eval harness against the live provider.
# A prompt is code: when a field's legal values are not stated, the model picks
# its own, and the cost lands as a silent doubling of the call budget.
# ---------------------------------------------------------------------------


def test_the_prompt_states_both_importance_values() -> None:
    """The first live eval run failed validation on ~90% of first attempts.

    Cause: the prompt's JSON example only ever showed `"importance": "core"` and
    the rules said "at least 3 of them core" without naming the legal values, so
    the model produced `"secondary"` for the rest. Every case then burned a
    second call on the reflection retry -- doubling latency and cost while
    looking like a model limitation. Naming the enum fixed it outright.
    """
    from app.services.taxonomy.prompts import ROLE_SYNTHESIS_SYSTEM

    assert '"core"' in ROLE_SYNTHESIS_SYSTEM
    assert '"nice_to_have"' in ROLE_SYNTHESIS_SYSTEM
    # And the example carries one of each, because a single-valued example is
    # what caused this in the first place.
    example_block = ROLE_SYNTHESIS_SYSTEM.split("Rules:")[0]
    assert '"importance": "core"' in example_block
    assert '"importance": "nice_to_have"' in example_block


def test_the_prompt_names_every_field_the_schema_requires() -> None:
    """A field the schema demands but the prompt never mentions is a guaranteed retry."""
    from app.services.taxonomy.prompts import ROLE_SYNTHESIS_SYSTEM
    from app.services.taxonomy.synthesis_schemas import SynthesizedLevel, SynthesizedSkill

    for field in list(SynthesizedLevel.model_fields) + list(SynthesizedSkill.model_fields):
        assert field in ROLE_SYNTHESIS_SYSTEM, f"the prompt never mentions {field!r}"


def test_the_prompt_states_the_numeric_ranges_the_schema_enforces() -> None:
    from app.services.taxonomy.prompts import ROLE_SYNTHESIS_SYSTEM

    # min_proficiency 0-3 and seniority_rank 1-8 are both rejected outside
    # range rather than clamped, so the prompt has to say so.
    assert "0-3" in ROLE_SYNTHESIS_SYSTEM
    assert "1-8" in ROLE_SYNTHESIS_SYSTEM
    assert "5 to 8" in ROLE_SYNTHESIS_SYSTEM


@pytest.mark.asyncio
async def test_an_invented_importance_value_is_rejected_not_coerced() -> None:
    """The exact payload the live model produced before the prompt fix.

    Kept as a test because the fail-closed behaviour is what made the defect
    visible at all: had `importance` been coerced to "core", the rows would have
    been silently wrong instead of retried.
    """
    import json

    bad = valid_payload()
    bad["skills"][3]["importance"] = "secondary"
    provider = ScriptedChatProvider([json.dumps(bad)] * 3)
    with (
        patch.object(role_synthesis, "get_settings", return_value=_settings()),
        patch.object(role_synthesis, "get_chat_provider", return_value=provider),
    ):
        level = await synthesize_level(CapConn(), "Junior Legal Associate")

    assert level is None
    assert provider.call_count == 3


# ---------------------------------------------------------------------------
# Un-migrated database: the role_levels write must degrade, not kill synthesis
# ---------------------------------------------------------------------------


class _UndefinedColumnError(Exception):
    """Stands in for asyncpg.exceptions.UndefinedColumnError.

    ``loader._is_undefined_column`` recognises it by class name, which is
    exactly the detection the write path is required to reuse.
    """


_UndefinedColumnError.__name__ = "UndefinedColumnError"


class _LevelInsertConn:
    """Records executes; optionally rejects any statement naming seniority_rank.

    ``transaction()`` is re-entrant here the way asyncpg's is: the nested use
    inside ``_write_level`` is a SAVEPOINT, so a failed first attempt must not
    leave the connection unusable for the retry.
    """

    def __init__(self, *, has_seniority_rank: bool, boom: Exception | None = None) -> None:
        self.has_seniority_rank = has_seniority_rank
        self.boom = boom
        self.executed: List[str] = []
        self.transaction_depth = 0
        self.max_transaction_depth = 0

    def transaction(self) -> Any:
        conn = self

        class _Ctx:
            async def __aenter__(_self) -> None:
                conn.transaction_depth += 1
                conn.max_transaction_depth = max(
                    conn.max_transaction_depth, conn.transaction_depth
                )

            async def __aexit__(_self, *_a: Any) -> bool:
                conn.transaction_depth -= 1
                return False

        return _Ctx()

    async def execute(self, sql: str, *args: Any) -> None:
        self.executed.append(sql)
        if "seniority_rank" in sql and not self.has_seniority_rank:
            raise self.boom or _UndefinedColumnError(
                'column "seniority_rank" of relation "role_levels" does not exist'
            )


async def _call_write_level(conn: Any) -> None:
    from app.services.taxonomy.synthetic_level_writer import _write_level

    await _write_level(
        conn,
        level_id="synth_legal.junior_legal_associate",
        track_id="synth_legal",
        ordinal=1,
        canonical_title="Junior Legal Associate",
        seniority_rank=1,
    )


@pytest.mark.asyncio
async def test_write_level_uses_seniority_rank_when_the_column_exists() -> None:
    conn = _LevelInsertConn(has_seniority_rank=True)
    await _call_write_level(conn)
    assert len(conn.executed) == 1
    assert "seniority_rank" in conn.executed[0]


@pytest.mark.asyncio
async def test_write_level_degrades_when_seniority_rank_is_not_migrated() -> None:
    """Against a database without migration 014, synthesis must still write.

    _write_level named seniority_rank unconditionally, so the INSERT raised
    UndefinedColumnError; internal_taxonomy logs and continues on that, which
    made role synthesis stop working entirely with no user-visible error.
    """
    conn = _LevelInsertConn(has_seniority_rank=False)
    await _call_write_level(conn)
    assert len(conn.executed) == 2
    assert "seniority_rank" in conn.executed[0]
    assert "seniority_rank" not in conn.executed[1]
    assert "INSERT INTO role_levels" in conn.executed[1]
    # A SAVEPOINT of the caller's transaction, never a second transaction:
    # the failed first attempt must not abort the other five writes.
    assert conn.max_transaction_depth == 1
    assert conn.transaction_depth == 0


@pytest.mark.asyncio
async def test_write_level_propagates_a_non_column_failure() -> None:
    """A transient failure must abort synthesis, not write unknown seniority."""
    conn = _LevelInsertConn(
        has_seniority_rank=False, boom=RuntimeError("connection reset by peer")
    )
    with pytest.raises(RuntimeError):
        await _call_write_level(conn)
    assert len(conn.executed) == 1
