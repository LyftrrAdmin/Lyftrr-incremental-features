"""Synthesis emits the SAME seniority band as the curated taxonomy.

Migration 014 filled one column from two scales: `ordinal` for curated levels
and the v1 prompt's 1-5 `ordinal_hint` for synthetic ones. The curated side is
re-based in 016; this is the synthetic side. The v1 hint scale is the band's
bottom five rungs with an open-ended top bucket ("principal or above"), so it is
carried across 1:1 and the prompt is re-based to emit the full 1-8 band
directly. See docs/role-seniority-and-exec-levels-spec.md section 4.
"""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.services.taxonomy.prompts import PROMPT_VERSION, ROLE_SYNTHESIS_SYSTEM
from app.services.taxonomy.synthesis_schemas import SynthesizedLevel

BAND_MIN, BAND_MAX = 1, 8


def _payload(**overrides) -> dict:
    base = {
        "canonical_title": "Chief Marketing Officer",
        "function_slug": "marketing",
        "industry": "Marketing",
        "seniority_rank": 8,
        "skills": [
            {"skill_key": "team_leadership", "label": "Team Leadership",
             "importance": "core", "min_proficiency": 3},
            {"skill_key": "stakeholder_mgmt", "label": "Stakeholder Management",
             "importance": "core", "min_proficiency": 3},
            {"skill_key": "strategy", "label": "Strategy",
             "importance": "core", "min_proficiency": 3},
            {"skill_key": "communication", "label": "Communication",
             "importance": "nice_to_have", "min_proficiency": 3},
            {"skill_key": "data_analysis", "label": "Data Analysis",
             "importance": "nice_to_have", "min_proficiency": 2},
        ],
        "rationale": "Executive marketing seat with full P&L and board reporting.",
    }
    base.update(overrides)
    return base


def test_synthesis_accepts_the_full_eight_rung_band() -> None:
    """The defect the v1 scale could not express: a C-level title capped at 5,
    which put a synthesized CMO level with a Principal Engineer."""
    level = SynthesizedLevel(**_payload(seniority_rank=8))
    assert level.seniority_rank == 8


@pytest.mark.parametrize("rank", list(range(BAND_MIN, BAND_MAX + 1)))
def test_every_band_value_validates(rank: int) -> None:
    assert SynthesizedLevel(**_payload(seniority_rank=rank)).seniority_rank == rank


@pytest.mark.parametrize("rank", [0, -1, 9, 12])
def test_off_band_values_are_rejected(rank: int) -> None:
    with pytest.raises(ValidationError):
        SynthesizedLevel(**_payload(seniority_rank=rank))


def test_stored_v1_rows_still_parse_under_the_deprecated_field_name() -> None:
    """`role_level_synthesis.raw_response` holds v1 objects keyed `ordinal_hint`.
    Replaying one must not crash, and 1..5 maps onto the band one for one."""
    payload = _payload()
    payload["ordinal_hint"] = payload.pop("seniority_rank")
    payload["ordinal_hint"] = 4
    level = SynthesizedLevel(**payload)
    assert level.seniority_rank == 4


def test_the_prompt_specifies_the_band_and_not_a_one_to_five_scale() -> None:
    lowered = ROLE_SYNTHESIS_SYSTEM.lower()
    assert "seniority_rank" in lowered
    assert "1-5 scale" not in lowered
    assert "1-8" in lowered
    # The band's own rungs, so the model picks a labelled level rather than
    # interpolating a number.
    for word in ("entry", "staff", "principal", "director", "vp", "c-level"):
        assert word in lowered, word


def test_prompt_version_was_bumped_off_v1() -> None:
    """v1 rows must stay attributable to the wording that produced them."""
    assert PROMPT_VERSION != "v1"


def test_the_writer_stores_the_synthesized_rank_unconverted() -> None:
    """One scale end to end: no arithmetic between the model's answer and the
    `role_levels.seniority_rank` column. A conversion is how the two scales
    would drift apart again."""
    import inspect

    from app.services.taxonomy import synthetic_level_writer

    source = inspect.getsource(synthetic_level_writer)
    assert "seniority_rank=synthesized.seniority_rank" in source
    assert "synthesized.ordinal_hint" not in source
