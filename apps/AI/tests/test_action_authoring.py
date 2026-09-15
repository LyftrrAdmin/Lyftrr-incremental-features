"""LLM authoring of milestone action rows: the ladder, the fallback, the cache.

The ladder is what guarantees a violating row cannot reach the database, so
every rung gets a case: clean pass, partial pass, retry recovery, retry
failure, mock provider, raised exception. The no-PII case is last and is the
organisation-level constraint on this work, which is why it is a test and not
a review note.
"""

from __future__ import annotations

import json
import pathlib
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest

from app.derivation.action_authoring import (
    MIN_SURVIVING_ROWS,
    AuthoredActions,
    _check,
    _repair,
    action_source_text,
    author_action_rows,
)
from app.derivation.cache import action_authoring_cache_key
from app.derivation.fallbacks import fallback_action_rows
from app.derivation.prompts import ACTION_AUTHORING_VERSION
from app.derivation.schemas import ActionDetail, MilestoneSkillOutcome, TaggedActivity
from app.derivation.validation import is_imperative, validate_action_rows

STAGE: dict[str, Any] = {
    "title": "Prove you can find load failures",
    "objective": "Own performance for one critical module",
    "skills_to_acquire": [
        {
            "skill_name": "Python",
            "skill_key": "python",
            "proficiency_target": "intermediate",
            "how_to_acquire": (
                "Build a load test harness for one module, then trace the slowest "
                "three calls to their cause."
            ),
        }
    ],
}

MILESTONE: dict[str, Any] = {
    "milestone": "Implement performance tests for a critical application module",
    "evidence": "Performance test reports, identified performance issues",
    "typical_timeline_months": 6,
}

SKILLS = [MilestoneSkillOutcome(skill_key="python", proficiency_target="intermediate")]


def good_rows_payload() -> str:
    """Four rows that satisfy R1-R13 against STAGE/MILESTONE."""
    return json.dumps(
        {
            "description": "Shows you can find and fix load failure before users do",
            "rows": [
                {
                    "action": "Publish the performance test report",
                    "skillKey": "python",
                    "details": ["Ranked list of findings", "Before metrics"],
                    "gain": "A written artefact a reviewer can check",
                },
                {
                    "action": "Build a load test harness for one module",
                    "skillKey": "python",
                    "details": ["Slowest three calls", "Harness scripts"],
                    "gain": "Repeatable measurement you can rerun any time",
                },
                {
                    "action": "Identify the slowest three calls",
                    "skillKey": "python",
                    "details": ["Call timings", "Ranked list of findings"],
                    "gain": "Knowing where the time actually goes",
                },
                {
                    "action": "Trace one bottleneck to its cause",
                    "skillKey": "python",
                    "details": ["Root cause notes", "Before metrics"],
                    "gain": "The habit of proving a cause instead of guessing",
                },
            ],
        }
    )


def bad_rows_payload(count: int = 4) -> str:
    """Rows that break R1 (noun phrase) and R8 (no details)."""
    return json.dumps(
        {
            "description": "Performance test reports, identified performance issues",
            "rows": [
                {"action": f"Performance test reports {i}", "skillKey": "python"}
                for i in range(count)
            ],
        }
    )


def blocking_rows_payload(count: int = 4) -> str:
    """Rows that break R11 - an invented capitalised term - and nothing else.

    R11 and R5 are the only two rules that can still cost a row, so this is
    now what an "unusable answer" has to look like. `bad_rows_payload()` above
    breaks R1/R8/R9 only, and after the severity work those rows are kept and
    flagged rather than discarded: that change of meaning is the fix, and the
    tests below say so explicitly.
    """
    return json.dumps(
        {
            "description": "Shows you can find and fix load failure before users do",
            "rows": [
                {
                    "action": f"Publish the Grafana Cloud Dashboard {i}",
                    "skillKey": "python",
                    "details": ["Ranked list of findings", "Call timings"],
                    "gain": "A written artefact a reviewer can check",
                }
                for i in range(count)
            ],
        }
    )


def mixed_rows_payload() -> str:
    """Three valid rows plus two broken ones, so a partial pass survives."""
    good = json.loads(good_rows_payload())
    good["rows"] = good["rows"][:3] + [
        {"action": "Specialized courses, hands-on projects", "skillKey": "python"},
        {"action": "Performance test reports", "skillKey": "python"},
    ]
    return json.dumps(good)


def chat_returning(*responses: str):
    """A chat provider double that answers with each response in turn."""
    provider = AsyncMock()
    provider.complete = AsyncMock(side_effect=list(responses))
    return provider


def real_provider_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    """Force the non-mock branch. With `mock`, authoring returns the fallback."""
    from app.derivation import action_authoring

    class _S:
        llm_chat_provider = "gemini"
        trajectory_action_authoring_enabled = True

    monkeypatch.setattr(action_authoring, "get_settings", lambda: _S())


# ---------------------------------------------------------------------------
# The ladder
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_clean_pass_returns_authored_rows(monkeypatch: pytest.MonkeyPatch) -> None:
    real_provider_settings(monkeypatch)
    provider = chat_returning(good_rows_payload())
    with patch(
        "app.derivation.action_authoring.get_chat_provider", return_value=provider
    ):
        result = await author_action_rows(MILESTONE, STAGE, SKILLS)

    assert len(result.rows) == 4
    assert result.all_confident is True
    assert result.description.startswith("Shows you can find")
    assert all(not r.needs_review for r in result.rows)
    assert all(2 <= len(r.details) <= 4 for r in result.rows)
    assert all(r.gain for r in result.rows)
    assert provider.complete.await_count == 1


@pytest.mark.asyncio
async def test_partial_pass_drops_bad_rows_and_flags_review(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    real_provider_settings(monkeypatch)
    provider = chat_returning(mixed_rows_payload())
    with patch(
        "app.derivation.action_authoring.get_chat_provider", return_value=provider
    ):
        result = await author_action_rows(MILESTONE, STAGE, SKILLS)

    # RE-SPECIFIED with the severity tiers. This payload is three clean rows
    # plus two weak ones, and every violation on those two is flag- or
    # repair-tier. Before, both were deleted; now both ship with needsReview,
    # because a row that is merely weakly phrased is still work the Riser can
    # do - and deleting it is what emptied the panel down to a template.
    assert len(result.rows) >= MIN_SURVIVING_ROWS
    assert provider.complete.await_count == 1
    assert result.provenance == "partial"
    assert result.all_confident is False
    # Nothing was dropped: no blocking violation fired.
    assert len(result.rows) >= 5
    # The three clean rows ship unflagged; the weak ones carry the flag.
    assert any(r.needs_review for r in result.rows)
    assert any(not r.needs_review for r in result.rows)
    # And the row the old gate deleted is still here, in some repaired form.
    assert any("courses" in r.action.lower() for r in result.rows)


@pytest.mark.asyncio
async def test_retry_recovers_when_the_first_answer_is_unusable(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    real_provider_settings(monkeypatch)
    # RE-SPECIFIED: the trigger has to be a *blocking* violation now. An
    # answer that only breaks R1 is no longer unusable - it is flagged.
    provider = chat_returning(blocking_rows_payload(), good_rows_payload())
    with patch(
        "app.derivation.action_authoring.get_chat_provider", return_value=provider
    ):
        result = await author_action_rows(MILESTONE, STAGE, SKILLS)

    assert provider.complete.await_count == 2
    assert len(result.rows) == 4
    assert result.all_confident is True
    assert result.provenance == "authored"
    # The retry names the rules that failed and the strings that failed them,
    # and names only the blocking ones - complaining about a rule we would
    # have tolerated spends a model call for nothing.
    retry_messages = provider.complete.await_args_list[1].args[0]
    note = retry_messages[-1]["content"]
    assert "rule R11" in note
    assert "Grafana Cloud Dashboard" in note
    assert "rule R1:" not in note


@pytest.mark.asyncio
async def test_retry_failure_falls_back_and_flags_every_row(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    real_provider_settings(monkeypatch)
    # RE-SPECIFIED: only a blocking answer twice over reaches the fallback.
    provider = chat_returning(blocking_rows_payload(), blocking_rows_payload())
    with patch(
        "app.derivation.action_authoring.get_chat_provider", return_value=provider
    ):
        result = await author_action_rows(MILESTONE, STAGE, SKILLS)

    assert provider.complete.await_count == 2
    assert result.all_confident is False
    assert result.provenance == "fallback"
    assert len(result.rows) >= 2
    assert all(r.needs_review for r in result.rows)
    # No authored description survives a failed authoring pass; echoing the
    # evidence back is the defect this work removes.
    assert result.description == ""


@pytest.mark.asyncio
async def test_mock_provider_takes_the_fallback_path(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Guards against a whole Phase C test run passing vacuously: with the mock
    # provider the ladder is never exercised, so this asserts the fallback IS
    # taken rather than pretending the model ran.
    from app.derivation import action_authoring

    class _S:
        llm_chat_provider = "mock"
        trajectory_action_authoring_enabled = True

    monkeypatch.setattr(action_authoring, "get_settings", lambda: _S())
    provider = chat_returning(good_rows_payload())
    with patch(
        "app.derivation.action_authoring.get_chat_provider", return_value=provider
    ):
        result = await author_action_rows(MILESTONE, STAGE, SKILLS)

    assert provider.complete.await_count == 0
    assert result.all_confident is False
    assert len(result.rows) >= 2
    assert all(r.needs_review for r in result.rows)


@pytest.mark.asyncio
async def test_a_raised_exception_falls_back(monkeypatch: pytest.MonkeyPatch) -> None:
    real_provider_settings(monkeypatch)
    provider = AsyncMock()
    provider.complete = AsyncMock(side_effect=RuntimeError("provider exploded"))
    with patch(
        "app.derivation.action_authoring.get_chat_provider", return_value=provider
    ):
        result = await author_action_rows(MILESTONE, STAGE, SKILLS)

    assert len(result.rows) >= 2
    assert result.all_confident is False


@pytest.mark.asyncio
async def test_no_skills_means_no_rows(monkeypatch: pytest.MonkeyPatch) -> None:
    real_provider_settings(monkeypatch)
    result = await author_action_rows(MILESTONE, STAGE, [])
    assert result.rows == []


# ---------------------------------------------------------------------------
# The fallback floor
# ---------------------------------------------------------------------------


def test_fallback_never_returns_fewer_than_two_rows() -> None:
    rows = fallback_action_rows(STAGE, MILESTONE, SKILLS)
    assert len(rows) >= 2
    assert all(r.needs_review for r in rows)
    assert all(r.gain for r in rows)


def test_fallback_survives_a_milestone_with_no_prose() -> None:
    rows = fallback_action_rows(STAGE, {"milestone": "Do the thing"}, SKILLS)
    assert len(rows) >= 2


def test_fallback_does_not_raise_when_the_stage_is_rubbish() -> None:
    rows = fallback_action_rows({"skills_to_acquire": "not a list"}, MILESTONE, SKILLS)
    assert len(rows) >= 2


def test_fallback_forced_exception_still_yields_the_floor() -> None:
    # The floor is the whole reason this function exists, so it is asserted
    # with the internals deliberately broken.
    with patch(
        "app.derivation.fallbacks._fallback_action_rows_inner",
        side_effect=RuntimeError("boom"),
    ):
        rows = fallback_action_rows(STAGE, MILESTONE, SKILLS)
    assert len(rows) >= 2
    assert all(r.needs_review for r in rows)


# ---------------------------------------------------------------------------
# The cache key
# ---------------------------------------------------------------------------


def test_cache_key_is_content_keyed_not_trajectory_keyed() -> None:
    source = action_source_text(STAGE, MILESTONE)
    import hashlib

    digest = hashlib.sha256(source.encode("utf-8")).hexdigest()[:16]
    key_a = action_authoring_cache_key(digest, prompt_version=ACTION_AUTHORING_VERSION)
    key_b = action_authoring_cache_key(digest, prompt_version=ACTION_AUTHORING_VERSION)
    # Two different Risers on two different trajectories hit the same entry,
    # because neither a trajectory id nor a user id is in the key.
    assert key_a == key_b
    assert "traj" not in key_a
    assert digest in key_a


def test_cache_key_changes_with_the_prompt_version() -> None:
    hit = action_authoring_cache_key("abc123", prompt_version="a1")
    miss = action_authoring_cache_key("abc123", prompt_version="a2")
    assert hit != miss


def test_cache_key_changes_when_the_catalog_content_changes() -> None:
    import hashlib

    def digest(milestone: dict[str, Any]) -> str:
        text = action_source_text(STAGE, milestone)
        return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]

    edited = {**MILESTONE, "evidence": "A completely different evidence line"}
    assert digest(MILESTONE) != digest(edited)


# ---------------------------------------------------------------------------
# No Riser data in the request. The organisation-level constraint on this work.
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_pii_never_reaches_the_authoring_request(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    real_provider_settings(monkeypatch)
    # The Riser's own fields sit on the SAME objects the prompt is built from,
    # so a careless "just serialise the milestone" would leak them.
    name = "Priya Raghunathan"
    email = "priya.raghunathan@example.com"
    employer = "Northwind Logistics Pvt Ltd"
    note = "wants to leave because of a difficult manager"
    milestone = {
        **MILESTONE,
        "riserName": name,
        "riserEmail": email,
        "currentEmployer": employer,
        "profileNote": note,
    }
    stage = {**STAGE, "riserName": name, "profileNote": note}

    provider = chat_returning(good_rows_payload())
    with patch(
        "app.derivation.action_authoring.get_chat_provider", return_value=provider
    ):
        await author_action_rows(milestone, stage, SKILLS)

    sent = json.dumps(provider.complete.await_args_list[0].args[0])
    for secret in (name, email, employer, note):
        assert secret not in sent, f"leaked into the prompt: {secret}"


def test_pii_never_reaches_the_cache_key() -> None:
    # The cache is shared between Risers, so a profile field in the key would
    # be a leak between users, not just a wasted entry.
    name = "Priya Raghunathan"
    source = action_source_text(
        {**STAGE, "riserName": name},
        {**MILESTONE, "riserName": name},
    )
    assert name not in source


def test_fallback_detail_lines_are_scope_not_instructions() -> None:
    """The fallback's own detail lines must satisfy R7.

    Detail lines are derived from the skill's ``how_to_acquire`` prose, which
    the catalog writes as instructions ("Build a load test harness for one
    module"). Emitted verbatim they read as a second, uncheckable checklist -
    so they are rewritten as noun phrases. This asserts the rewrite, and it is
    the case whose absence let an R7-violating fallback ship.
    """
    # Two skills, so the pool is not emptied by the rows taking the only
    # skill's prose - which is the single-skill case asserted below.
    stage = {
        **STAGE,
        "skills_to_acquire": [
            *STAGE["skills_to_acquire"],
            {
                "skill_name": "Observability",
                "skill_key": "python",
                "proficiency_target": "intermediate",
                "how_to_acquire": "Instrument one service with request timings and error rates.",
            },
        ],
    }
    rows = fallback_action_rows(stage, MILESTONE, SKILLS)
    details = [d.text for r in rows for d in r.details]
    assert details, "expected the fallback to derive detail lines from the skill prose"
    for text in details:
        assert not is_imperative(text), f"detail reads as an instruction: {text!r}"
        assert not text.endswith("."), f"detail ends with a period: {text!r}"


def test_fallback_rows_pass_the_content_rules_they_can() -> None:
    # The fallback is the floor the whole feature rests on, so it is held to
    # the same linter as the authored path for every rule it can satisfy.
    rows = fallback_action_rows(STAGE, MILESTONE, SKILLS)
    violations = validate_action_rows(
        [
            {
                "action": r.action,
                "skillKey": r.skill_key,
                "details": [{"text": d.text} for d in r.details],
                "gain": r.gain,
            }
            for r in rows
        ],
        milestone_name=str(MILESTONE["milestone"]),
        source_text=action_source_text(STAGE, MILESTONE),
        evidence=str(MILESTONE["evidence"]),
        report=True,
    )
    # R8 is the one rule the fallback may miss: the catalog prose does not
    # always yield two usable detail lines, and inventing filler to satisfy a
    # count is worse than emitting none.
    unexpected = [v for v in violations if v.rule_id != "R8"]
    assert not unexpected, f"fallback broke rules it should satisfy: {unexpected}"


def test_fallback_rows_never_carry_a_comma_joined_undertaking() -> None:
    """R2 on the fallback's own output.

    ", then trace the calls" sequences a second undertaking rather than
    qualifying the first, so the splitter has to break on it. It did not, and
    the result was a row carrying a comma and truncated mid-phrase.
    """
    rows = fallback_action_rows(STAGE, MILESTONE, SKILLS)
    for row in rows:
        assert ", then" not in row.action.lower(), row.action
        assert row.action.count(",") == 0, row.action
        assert is_imperative(row.action), row.action


# --------------------------------------------------------------------------
# _repair: a fixable row is rewritten, not deleted (spec F3)
# --------------------------------------------------------------------------

GOOD_GAIN = "Repeatable measurement you can rerun any time"


def make_row(action: str, details: list[str], gain: str = GOOD_GAIN) -> TaggedActivity:
    return TaggedActivity(
        action=action,
        skill_key="python",
        details=[ActionDetail(text=t) for t in details],
        gain=gain,
    )


def repair_once(
    rows: list[TaggedActivity], description: str = ""
) -> tuple[list[TaggedActivity], list[str]]:
    """Validate, repair, and report which rules still fire afterwards."""
    violations = _check(
        rows,
        stage=STAGE,
        milestone=MILESTONE,
        description=description,
        allowed_keys={"python"},
    )
    repaired, remaining = _repair(
        rows,
        violations,
        stage=STAGE,
        milestone=MILESTONE,
        description=description,
        allowed_keys={"python"},
    )
    return repaired, sorted({v.rule_id for v in remaining})


def test_repair_splits_a_packed_row_into_two_rows() -> None:
    # R2. Before this, the whole row was dropped and the milestone lost both
    # undertakings.
    rows, remaining = repair_once(
        [
            make_row(
                "Build a load test harness for one module, then trace the "
                "slowest three calls",
                [
                    "Harness scripts",
                    "Slowest three calls",
                    "Call timings",
                    "Ranked list of findings",
                ],
            )
        ]
    )
    assert len(rows) == 2, [r.action for r in rows]
    assert rows[0].action == "Build a load test harness for one module"
    assert rows[1].action == "Trace the slowest three calls"
    assert "R2" not in remaining and remaining == []
    # And the two rows do not share sub-points - that is the other defect.
    assert {d.text for d in rows[0].details}.isdisjoint({d.text for d in rows[1].details})


def test_repair_drops_the_connective_the_split_leaves_behind() -> None:
    # split_undertakings() returns "then trace ..."; without to_imperative()
    # the second row would fail R1 on the connective.
    rows, _ = repair_once(
        [
            make_row(
                "Build a load test harness for one module, then trace the "
                "slowest three calls",
                ["Harness scripts", "Slowest three calls", "Call timings", "Timings"],
            )
        ]
    )
    assert not rows[1].action.lower().startswith("then")


def test_repair_clips_an_over_long_row() -> None:
    # R3.
    long_action = (
        "Publish the performance test report covering every slowest call "
        "timing measured across one critical module"
    )
    assert len(long_action) > 90
    rows, remaining = repair_once(
        [make_row(long_action, ["Ranked list of findings", "Call timings"])]
    )
    assert len(rows) == 1
    assert len(rows[0].action) <= 90
    assert not rows[0].action.endswith(".")
    assert "R3" not in remaining


def test_repair_rewrites_an_instruction_sub_point_as_scope() -> None:
    # R7. The done criterion: rewritten, not dropped.
    rows, remaining = repair_once(
        [
            make_row(
                "Build a load test harness for one module",
                ["Trace the slowest three calls", "Harness scripts"],
            )
        ]
    )
    assert len(rows) == 1
    assert [d.text for d in rows[0].details] == ["Slowest three calls", "Harness scripts"]
    assert "R7" not in remaining


def test_repair_dedupes_repeated_sub_points() -> None:
    # R8.
    rows, remaining = repair_once(
        [
            make_row(
                "Build a load test harness for one module",
                ["Harness scripts", "Harness scripts", "Call timings"],
            )
        ]
    )
    assert [d.text for d in rows[0].details] == ["Harness scripts", "Call timings"]
    assert "R8" not in remaining


def test_repair_drops_a_duplicate_row() -> None:
    # R12. Also guards the split: two fragments can collide.
    rows, remaining = repair_once(
        [
            make_row("Build a load test harness for one module",
                     ["Harness scripts", "Call timings"]),
            make_row("Build a load test harness for one module",
                     ["Harness scripts", "Call timings"]),
        ]
    )
    assert len(rows) == 1
    assert "R12" not in remaining


def test_repair_leaves_a_clean_row_untouched() -> None:
    clean = [
        make_row("Build a load test harness for one module",
                 ["Harness scripts", "Call timings"]),
    ]
    rows, remaining = repair_once(clean)
    assert rows == clean and remaining == []


def test_repair_is_idempotent() -> None:
    # Runs once by design. Asserted so a future loop cannot creep in.
    start = [
        make_row(
            "Build a load test harness for one module, then trace the slowest "
            "three calls",
            ["Trace the slowest three calls", "Harness scripts", "Call timings",
             "Ranked list of findings"],
        ),
        make_row(
            "Publish the performance test report covering every slowest call "
            "timing measured across one critical module",
            ["Ranked list of findings", "Before metrics"],
        ),
    ]
    once, first_remaining = repair_once(start)
    twice, second_remaining = repair_once(once)
    assert [r.action for r in twice] == [r.action for r in once]
    assert [[d.text for d in r.details] for r in twice] == [
        [d.text for d in r.details] for r in once
    ]
    assert second_remaining == first_remaining


def test_repair_never_returns_a_row_it_made_worse() -> None:
    # The output is re-validated before it counts as a survivor, so a repair
    # cannot smuggle in a new blocking violation.
    rows, remaining = repair_once(
        [
            make_row(
                "Build a load test harness for one module, then trace the "
                "slowest three calls",
                ["Trace the slowest three calls", "Harness scripts",
                 "Call timings", "Ranked list of findings"],
            )
        ]
    )
    assert "R5" not in remaining and "R11" not in remaining
    for repaired_row in rows:
        assert repaired_row.action
        assert len(repaired_row.details) >= 2


# --------------------------------------------------------------------------
# The tiered gate: what a violation costs (spec F2)
# --------------------------------------------------------------------------


def good_rows_plus_one_blocking_row() -> str:
    """The four clean rows, plus one row carrying an invented entity."""
    payload = json.loads(good_rows_payload())
    payload["rows"].append(json.loads(blocking_rows_payload(1))["rows"][0])
    return json.dumps(payload)


@pytest.mark.asyncio
async def test_only_a_blocking_violation_costs_a_row(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    real_provider_settings(monkeypatch)
    provider = chat_returning(good_rows_plus_one_blocking_row())
    with patch(
        "app.derivation.action_authoring.get_chat_provider", return_value=provider
    ):
        result = await author_action_rows(MILESTONE, STAGE, SKILLS)

    # The R11 row is gone; the four clean ones are kept; no retry was spent.
    assert len(result.rows) == 4
    assert all("Grafana" not in r.action for r in result.rows)
    assert provider.complete.await_count == 1
    assert result.provenance == "partial"
    assert result.all_confident is False


@pytest.mark.asyncio
async def test_provenance_distinguishes_the_three_branches(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Without this field, "partial" and "fallback" look identical from the
    # outside - both all_confident=False with rows flagged - and the eval
    # harness cannot compute a fallback rate. That is how a 75% fallback rate
    # shipped unnoticed.
    real_provider_settings(monkeypatch)

    cases = {
        "authored": good_rows_payload(),
        "partial": mixed_rows_payload(),
    }
    for expected, payload in cases.items():
        provider = chat_returning(payload)
        with patch(
            "app.derivation.action_authoring.get_chat_provider", return_value=provider
        ):
            result = await author_action_rows(MILESTONE, STAGE, SKILLS)
        assert result.provenance == expected, (expected, result.provenance)

    provider = chat_returning(blocking_rows_payload(), blocking_rows_payload())
    with patch(
        "app.derivation.action_authoring.get_chat_provider", return_value=provider
    ):
        result = await author_action_rows(MILESTONE, STAGE, SKILLS)
    assert result.provenance == "fallback"

    # all_confident keeps its old meaning: a clean first pass and nothing else.
    # It is what gates the Redis write, so a flagged row must never be sticky.
    assert AuthoredActions(rows=[], description="", all_confident=True).provenance == (
        "authored"
    )


@pytest.mark.asyncio
async def test_a_flag_tier_answer_no_longer_spends_a_retry(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # bad_rows_payload() breaks R1, R8 and R9 on every row. Before the tiers
    # that emptied the milestone and burned a second model call; now it is one
    # call and four flagged rows.
    real_provider_settings(monkeypatch)
    provider = chat_returning(bad_rows_payload())
    with patch(
        "app.derivation.action_authoring.get_chat_provider", return_value=provider
    ):
        result = await author_action_rows(MILESTONE, STAGE, SKILLS)

    assert provider.complete.await_count == 1
    assert len(result.rows) == 4
    assert all(r.needs_review for r in result.rows)
    assert result.provenance == "partial"


# --------------------------------------------------------------------------
# The fallback stops looking like a fallback (spec F5)
# --------------------------------------------------------------------------

ONE_SKILL_STAGE: dict[str, Any] = {
    "title": "Prove you can find load failures",
    "objective": "Own performance for one critical module",
    "skills_to_acquire": [
        {
            "skill_name": "Performance Testing",
            "skill_key": "python",
            "proficiency_target": "advanced",
            "how_to_acquire": (
                "Build a load test harness for one module, then trace the "
                "slowest three calls to their cause. Publish a ranked list of "
                "findings."
            ),
        }
    ],
}

THREE_SKILL_STAGE: dict[str, Any] = {
    "title": ONE_SKILL_STAGE["title"],
    "objective": ONE_SKILL_STAGE["objective"],
    "skills_to_acquire": [
        ONE_SKILL_STAGE["skills_to_acquire"][0],
        {
            "skill_name": "Security Testing Basics",
            "skill_key": "security",
            "proficiency_target": "intermediate",
            "how_to_acquire": (
                "Run a SAST scan on one service. Triage the findings with the "
                "owning team."
            ),
        },
        {
            "skill_name": "Cloud Testing Strategies",
            "skill_key": "cloud",
            "proficiency_target": "entry",
            "how_to_acquire": (
                "Design a test plan for a cloud native deployment. Review it "
                "with a senior peer."
            ),
        },
    ],
}

RICH_MILESTONE: dict[str, Any] = {
    "milestone": "Implement performance tests for a critical application module",
    "evidence": (
        "Performance test reports, identified performance issues, contributed "
        "to their resolution"
    ),
    "typical_timeline_months": 6,
}


def detail_pairs(rows: list[TaggedActivity]) -> list[frozenset[str]]:
    return [frozenset(d.text for d in r.details) for r in rows if r.details]


@pytest.mark.parametrize(
    "stage", [ONE_SKILL_STAGE, THREE_SKILL_STAGE], ids=["one_skill", "three_skills"]
)
def test_no_two_fallback_rows_share_a_detail_pair(stage: dict[str, Any]) -> None:
    # The reported defect: one pair of sub-points printed under every row, on
    # every milestone in the stage.
    rows = fallback_action_rows(stage, RICH_MILESTONE, SKILLS)
    pairs = detail_pairs(rows)
    assert pairs, "expected at least one row to carry sub-points"
    assert len(pairs) == len(set(pairs)), [sorted(p) for p in pairs]


@pytest.mark.parametrize(
    "stage", [ONE_SKILL_STAGE, THREE_SKILL_STAGE], ids=["one_skill", "three_skills"]
)
def test_no_two_fallback_rows_share_an_outcome_line(stage: dict[str, Any]) -> None:
    # "Evidence at the level this stage is judged on" was printed under every
    # row of every milestone, because the lookup was keyed on the proficiency
    # target and every row in a milestone shares one.
    rows = fallback_action_rows(stage, RICH_MILESTONE, SKILLS)
    gains = [r.gain for r in rows]
    assert all(gains), gains
    assert len(gains) == len(set(gains)), gains


@pytest.mark.parametrize(
    "stage", [ONE_SKILL_STAGE, THREE_SKILL_STAGE], ids=["one_skill", "three_skills"]
)
def test_the_composed_outcome_line_passes_r9_and_r10(stage: dict[str, Any]) -> None:
    rows = fallback_action_rows(stage, RICH_MILESTONE, SKILLS)
    violations = validate_action_rows(
        [
            {
                "action": r.action,
                "skillKey": r.skill_key,
                "details": [{"text": d.text} for d in r.details],
                "gain": r.gain,
            }
            for r in rows
        ],
        milestone_name=str(RICH_MILESTONE["milestone"]),
        milestone_description="",
        source_text=action_source_text(stage, RICH_MILESTONE),
        evidence=str(RICH_MILESTONE["evidence"]),
        allowed_skill_keys={s.skill_key for s in SKILLS},
        report=True,
    )
    broken = sorted({v.rule_id for v in violations})
    # R9 (no gain), R10 (gain restates the row) and R11 (invented entity) are
    # the rules the composed line could break. R8 can still fire: a row the
    # partitioned pool cannot give two distinct sub-points to gets none, which
    # is deliberate and predates this change.
    assert "R9" not in broken and "R10" not in broken and "R11" not in broken, broken
    assert "R5" not in broken, broken


def test_a_single_skill_milestone_runs_out_of_pairs_rather_than_repeating() -> None:
    # Three fragments of prose make exactly three distinct pairs. The rows
    # beyond that carry nothing, which is the documented trade: a row with no
    # sub-points beats a row echoing its sibling.
    rows = fallback_action_rows(ONE_SKILL_STAGE, RICH_MILESTONE, SKILLS)
    with_details = [r for r in rows if r.details]
    assert with_details, "the first rows must still carry sub-points"
    for row in rows:
        assert len(row.details) in (0, 2), [d.text for d in row.details]
    assert len(detail_pairs(rows)) == len(set(detail_pairs(rows)))


def test_the_identical_outcome_line_is_gone_from_the_codebase() -> None:
    # The exact string from the screenshots, asserted absent so it cannot come
    # back through a merge.
    from app.derivation import fallbacks

    source = pathlib.Path(fallbacks.__file__).read_text(encoding="utf-8")
    assert "Evidence at the level this stage is judged on" not in source
    assert not hasattr(fallbacks, "_GAIN_BY_TARGET")
