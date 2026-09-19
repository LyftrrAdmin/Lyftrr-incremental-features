"""Stage-detail split: stages > TRAJECTORY_DETAILED_STAGE_COUNT are light.

Light means: zero LLM calls, no derivation-cache traffic, single-sentence
checkable actions (details == [], gain is None), and description/rationale
forced to empty *strings* — the backend job processor calls .slice() on the
description and Math.floor() on careerValueInr
(apps/backend/src/services/trajectory-job-processor.ts:765/770), so a None or
missing field there is a crash, not a cosmetic issue.
"""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from app.derivation.light_mode import build_light_derivation, is_light_stage
from app.derivation.pipeline import _source_hash, enrich_milestones_payload
from app.services.trajectory_milestone_fallback import (
    normalize_llm_milestones_payload,
)

CATALOG_STAGE = {
    "stage_number": 3,
    "title": "Consolidation",
    "skills_to_acquire": [
        {"skill_name": "Python", "skill_key": "python"},
        {"skill_name": "SQL", "skill_key": "sql"},
    ],
}


def _three_stage_payload() -> dict:
    def stage(n: int) -> dict:
        return {
            "number": n,
            "name": f"Stage {n}",
            "milestones": [
                {
                    "sortOrder": 1,
                    "name": f"Milestone s{n}",
                    "description": f"Original description {n}",
                    "rationale": f"Original rationale {n}",
                    "recommendedActions": [
                        "Ship a project end to end",
                        "Present results to stakeholders",
                        "Mentor one junior engineer",
                    ],
                    "careerValueInr": 400_000,
                }
            ],
            "skills": [{"name": "Python"}],
        }

    return {"stages": [stage(1), stage(2), stage(3)], "detailsCache": {}}


def _catalog_doc() -> dict:
    return {
        "stages": [
            {
                "stage_number": n,
                "title": f"Stage {n}",
                "skills_to_acquire": [
                    {"skill_name": "Python", "skill_key": "python"},
                    {"skill_name": "SQL", "skill_key": "sql"},
                ],
            }
            for n in (1, 2, 3)
        ]
    }


def _patched_settings(mock_settings, detailed_stage_count: int = 2) -> None:
    mock_settings.return_value.trajectory_derivation_enabled = True
    mock_settings.return_value.derivation_taxonomy_version = "v1"
    mock_settings.return_value.llm_chat_provider = "mock"
    mock_settings.return_value.trajectory_action_authoring_enabled = False
    mock_settings.return_value.trajectory_detailed_stage_count = detailed_stage_count


async def _enrich(payload, *, detailed_stage_count: int = 2):
    with patch("app.derivation.pipeline.get_settings") as mock_settings:
        _patched_settings(mock_settings, detailed_stage_count)
        with patch(
            "app.derivation.pipeline.get_cached_derivation",
            new=AsyncMock(return_value=None),
        ), patch(
            "app.derivation.pipeline.set_cached_derivation",
            new=AsyncMock(),
        ):
            return await enrich_milestones_payload(
                payload,
                catalog_trajectory_id="traj-split",
                catalog_doc=_catalog_doc(),
            )


# 1. Threshold logic ---------------------------------------------------------


def test_threshold_default_two() -> None:
    assert not is_light_stage(1, 2)
    assert not is_light_stage(2, 2)
    assert is_light_stage(3, 2)
    assert is_light_stage(4, 2)


def test_threshold_zero_means_all_light() -> None:
    assert is_light_stage(1, 0)
    # Negative values behave like zero, never like "stage > -5".
    assert is_light_stage(1, -5)


def test_threshold_99_is_the_rollback_path() -> None:
    for n in (1, 2, 3, 4, 5, 6):
        assert not is_light_stage(n, 99)


# 2. Light row shape ---------------------------------------------------------


def test_light_derivation_row_shape() -> None:
    actions = [
        "Ship a project end to end",
        "Present results to stakeholders",
        "Mentor one junior engineer",
        "Run a retro on the quarter",
    ]
    d = build_light_derivation(
        stage_number=3,
        sort_order=1,
        actions=actions,
        catalog_stage=CATALOG_STAGE,
        source_hash="h" * 16,
    )
    assert d.milestone_id == "s3-m1"
    assert d.derivation_status == "derived"
    assert d.authored_description == ""
    assert [s.skill_key for s in d.skills_to_develop] == ["python", "sql"]
    assert len(d.tagged_activities) == 4
    # Round-robin tagging across the two stage skills.
    assert [r.skill_key for r in d.tagged_activities] == [
        "python",
        "sql",
        "python",
        "sql",
    ]
    for row in d.tagged_activities:
        assert row.details == [], "light rows must never carry sub-bullets"
        assert row.gain is None, "light rows must never carry an Outcome line"
        assert row.needs_review is False
        assert row.action in actions


# 3. Backend-crash regression lock ------------------------------------------


def test_normalization_locks_the_backend_string_contract() -> None:
    raw = {
        "stages": [
            {
                "number": 1,
                "milestones": [
                    {
                        "sortOrder": 1,
                        "name": "Detailed",
                        "description": "Keep this stage-1 description",
                        "rationale": "Keep this rationale",
                        "recommendedActions": ["Do the thing"],
                        "careerValueInr": 250_000,
                    }
                ],
            },
            {
                "number": 3,
                "milestones": [
                    {
                        "sortOrder": 1,
                        "name": "Light but the model ignored instructions",
                        "description": "A long description the model was told not to write",
                        "rationale": None,
                        "recommendedActions": [
                            "x" * 200,
                            "Second action",
                            "Third action",
                            "Fourth action",
                            "Fifth action gets dropped",
                        ],
                        "careerValueInr": 300_000,
                    }
                ],
            },
        ]
    }
    out = normalize_llm_milestones_payload(raw, detailed_stage_count=2)
    assert out is not None
    detailed = out["stages"][0]["milestones"][0]
    light = out["stages"][1]["milestones"][0]

    assert detailed["description"] == "Keep this stage-1 description"
    assert detailed["rationale"] == "Keep this rationale"

    # Backend calls .slice() on description: empty *string*, never None/absent.
    assert light["description"] == "" and isinstance(light["description"], str)
    assert light["rationale"] == "" and isinstance(light["rationale"], str)
    # Backend calls Math.floor(careerValueInr): must survive normalization.
    assert light["careerValueInr"] == 300_000
    assert len(light["recommendedActions"]) == 4
    assert all(len(a) <= 120 for a in light["recommendedActions"])


def test_normalization_coerces_missing_description_on_detailed_stages() -> None:
    raw = {
        "stages": [
            {
                "number": 1,
                "milestones": [{"sortOrder": 1, "name": "No description at all"}],
            }
        ]
    }
    out = normalize_llm_milestones_payload(raw, detailed_stage_count=2)
    assert out is not None
    m = out["stages"][0]["milestones"][0]
    assert m["description"] == "" and isinstance(m["description"], str)
    assert m["rationale"] == "" and isinstance(m["rationale"], str)


# 4. Stage 1–2 parity --------------------------------------------------------


@pytest.mark.asyncio
async def test_detailed_stages_unchanged_by_the_split() -> None:
    enriched = await _enrich(_three_stage_payload(), detailed_stage_count=2)
    for idx in (0, 1):
        milestone = enriched["stages"][idx]["milestones"][0]
        # The detailed pipeline (mock provider -> taxonomy fallback) still owns
        # stages 1-2: descriptions survive, rows are tagged as before.
        assert milestone["description"] == f"Original description {idx + 1}"
        assert milestone["rationale"] == f"Original rationale {idx + 1}"
        assert milestone["skillsToDevelop"]
        assert milestone["taggedActivities"]
        assert milestone["careerValueInr"] == 400_000


@pytest.mark.asyncio
async def test_light_stage_shape_after_enrichment() -> None:
    enriched = await _enrich(_three_stage_payload(), detailed_stage_count=2)
    milestone = enriched["stages"][2]["milestones"][0]
    assert milestone["description"] == "" and isinstance(milestone["description"], str)
    assert milestone["rationale"] == "" and isinstance(milestone["rationale"], str)
    assert milestone["careerValueInr"] == 400_000
    assert milestone["derivationStatus"] == "derived"
    rows = milestone["taggedActivities"]
    assert len(rows) == 3
    for row in rows:
        assert row["details"] == []
        assert row["gain"] is None
        assert row["skillKey"] in {"python", "sql"}


# 5. Cache-mode isolation ----------------------------------------------------


def test_source_hash_is_mode_scoped() -> None:
    kwargs = dict(
        milestone_name="Milestone",
        milestone_description="Description",
        stage_skills=[{"skill_key": "python"}],
        actions=["Do a thing"],
    )
    assert _source_hash(mode="light", **kwargs) != _source_hash(
        mode="detailed", **kwargs
    )


@pytest.mark.asyncio
async def test_light_path_never_touches_the_cache() -> None:
    payload = {
        "stages": [_three_stage_payload()["stages"][2]],  # stage 3 only
        "detailsCache": {},
    }
    get_cache = AsyncMock(return_value=None)
    set_cache = AsyncMock()
    with patch("app.derivation.pipeline.get_settings") as mock_settings:
        _patched_settings(mock_settings, 2)
        with patch(
            "app.derivation.pipeline.get_cached_derivation", new=get_cache
        ), patch("app.derivation.pipeline.set_cached_derivation", new=set_cache):
            await enrich_milestones_payload(
                payload,
                catalog_trajectory_id="traj-split",
                catalog_doc=_catalog_doc(),
            )
    get_cache.assert_not_called()
    set_cache.assert_not_called()


# 6. Zero LLM calls when light -----------------------------------------------


@pytest.mark.asyncio
async def test_light_stage_makes_zero_llm_calls() -> None:
    payload = {
        "stages": [_three_stage_payload()["stages"][2]],  # stage 3 only
        "detailsCache": {},
    }

    def _boom(*args, **kwargs):
        raise AssertionError("LLM step called for light stage")

    with patch("app.derivation.pipeline.get_settings") as mock_settings:
        _patched_settings(mock_settings, 2)
        with patch(
            "app.derivation.pipeline.get_cached_derivation",
            new=AsyncMock(return_value=None),
        ), patch(
            "app.derivation.pipeline.set_cached_derivation", new=AsyncMock()
        ), patch(
            "app.derivation.pipeline.derive_milestone_skills", side_effect=_boom
        ), patch(
            "app.derivation.pipeline.author_action_rows", side_effect=_boom
        ), patch(
            "app.derivation.pipeline.tag_activities_with_skills", side_effect=_boom
        ):
            enriched = await enrich_milestones_payload(
                payload,
                catalog_trajectory_id="traj-split",
                catalog_doc=_catalog_doc(),
            )
    assert enriched["stages"][0]["milestones"][0]["taggedActivities"]


# 7. Empty-skills fallback ---------------------------------------------------


def test_light_derivation_with_no_resolvable_skills_ships_empty_rows() -> None:
    d = build_light_derivation(
        stage_number=3,
        sort_order=1,
        actions=["Do something useful"],
        catalog_stage={"title": "Stage 3", "skills_to_acquire": []},
        source_hash="h" * 16,
    )
    # Never invent a skill key: the backend's synthesize fallback
    # (trajectory-job-processor.ts:733) owns the zero-skills case.
    assert d.tagged_activities == []
    assert d.skills_to_develop == []


@pytest.mark.asyncio
async def test_light_stage_without_skills_keeps_actions_and_career_value() -> None:
    payload = {
        "stages": [_three_stage_payload()["stages"][2]],
        "detailsCache": {},
    }
    doc = {"stages": [{"stage_number": 3, "title": "Stage 3", "skills_to_acquire": []}]}
    with patch("app.derivation.pipeline.get_settings") as mock_settings:
        _patched_settings(mock_settings, 2)
        with patch(
            "app.derivation.pipeline.get_cached_derivation",
            new=AsyncMock(return_value=None),
        ), patch("app.derivation.pipeline.set_cached_derivation", new=AsyncMock()):
            enriched = await enrich_milestones_payload(
                payload,
                catalog_trajectory_id="traj-split",
                catalog_doc=doc,
            )
    milestone = enriched["stages"][0]["milestones"][0]
    assert milestone["taggedActivities"] == []
    # recommendedActions fall back to the payload's own list, and the reward
    # amount survives for the backend's Math.floor().
    assert len(milestone["recommendedActions"]) == 3
    assert milestone["careerValueInr"] == 400_000


# 8. Refine path stays light -------------------------------------------------


@pytest.mark.asyncio
async def test_re_enrichment_keeps_light_stages_light() -> None:
    # refine_trajectory_milestones / drift regen re-run this same function on
    # an already-enriched payload with stage numbers preserved.
    once = await _enrich(_three_stage_payload(), detailed_stage_count=2)
    twice = await _enrich(once, detailed_stage_count=2)
    milestone = twice["stages"][2]["milestones"][0]
    assert milestone["description"] == ""
    assert milestone["rationale"] == ""
    for row in milestone["taggedActivities"]:
        assert row["details"] == []
        assert row["gain"] is None
