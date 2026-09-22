"""The enrich pass must not flatten what Edit Roadmap just authored.

The defect this pins: a Riser added a custom stage, it landed at position 3,
and it rendered as a flat checkbox list while stages 1 and 2 rendered bullets
and an Outcome line. The refine pass *had* authored full rows -- the stored
preview payload carried 4 milestones with 26 rows, details and gain on every
one. What killed them was the step after: the backend still calls
``/internal/trajectory/enrich-derivations`` (its ``payloadNeedsEnrichment``
check is payload-wide, and stages 1-2 are catalog-mapped milestones that have
never carried tagged activities), and that pipeline re-derived every stage and
applied ``is_light_stage(3, 2)`` -- replacing the authored rows with
single-sentence ones and blanking the description.

The rule these tests encode:

* a stage created through Edit Roadmap stays detailed at **any** position;
* a milestone added through Edit Roadmap to an existing light stage keeps its
  detail, and the rest of that stage stays light;
* a questionnaire-generated roadmap is completely unaffected -- stages 1..N
  detailed, N+1 onwards light.
"""

from __future__ import annotations

from typing import Any, Dict, List

import pytest

from app.derivation.pipeline import enrich_milestones_payload, has_authored_rows


def row(action: str, *, rich: bool = True) -> Dict[str, Any]:
    out: Dict[str, Any] = {"action": action, "skillKey": "python", "needsReview": False}
    if rich:
        out["details"] = [{"text": "the working notes"}, {"text": "one reviewer comment"}]
        out["gain"] = "evidence a reviewer can check"
    else:
        out["details"] = []
        out["gain"] = None
    return out


def milestone(
    order: int,
    name: str,
    *,
    tagged: List[Dict[str, Any]] | None = None,
) -> Dict[str, Any]:
    out: Dict[str, Any] = {
        "sortOrder": order,
        "name": name,
        "description": f"{name} description",
        "rationale": f"{name} rationale",
        "recommendedActions": ["Do the first thing", "Do the second thing"],
        "careerValueInr": 400_000,
    }
    if tagged is not None:
        out["taggedActivities"] = tagged
    return out


def stage(number: int, name: str, milestones: List[Dict[str, Any]]) -> Dict[str, Any]:
    return {
        "number": number,
        "name": name,
        "timelineLabel": "6m",
        "milestones": milestones,
        "skills": [{"name": "Python"}],
    }


class _Settings:
    trajectory_derivation_enabled = True
    trajectory_detailed_stage_count = 2
    derivation_taxonomy_version = "v1"
    llm_chat_provider = "mock"


@pytest.fixture(autouse=True)
def settings(monkeypatch: pytest.MonkeyPatch) -> None:
    import app.derivation.pipeline as pipeline

    monkeypatch.setattr(pipeline, "get_settings", lambda: _Settings())


# ---------------------------------------------------------------------------
# The predicate
# ---------------------------------------------------------------------------


def test_authored_rows_are_recognised() -> None:
    assert has_authored_rows(milestone(1, "M", tagged=[row("Ship it")])) is True


@pytest.mark.parametrize(
    "tagged",
    [None, [], [row("Ship it", rich=False)]],
    ids=["no key", "empty list", "light rows"],
)
def test_everything_else_is_not_authored(tagged: Any) -> None:
    """A light row has neither a detail line nor an outcome. That is the tell."""
    assert has_authored_rows(milestone(1, "M", tagged=tagged)) is False


# ---------------------------------------------------------------------------
# The rule
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_a_custom_stage_at_position_3_keeps_its_detail() -> None:
    """The reported defect, as a test."""
    payload = {
        "stages": [
            stage(3, "Vibe coding", [
                milestone(1, "Master AI-augmented workflows", tagged=[
                    row("Write a module spec before prompting"),
                    row("Review every generated diff"),
                ]),
            ])
        ],
        "detailsCache": {},
    }

    out = await enrich_milestones_payload(
        payload, catalog_trajectory_id="", catalog_doc={}
    )

    m = out["stages"][0]["milestones"][0]
    # Compared as a set: `personalize_tagged_activities` still runs on a
    # preserved milestone and orders rows by readiness gap. Reordering is
    # wanted; replacing them is not.
    assert {r["action"] for r in m["taggedActivities"]} == {
        "Write a module spec before prompting",
        "Review every generated diff",
    }
    assert all(r["details"] for r in m["taggedActivities"])
    assert all(r["gain"] for r in m["taggedActivities"])
    # The light path blanks both of these. It must not have run.
    assert m["description"] == "Master AI-augmented workflows description"
    assert m["rationale"] == "Master AI-augmented workflows rationale"


@pytest.mark.asyncio
async def test_one_added_milestone_does_not_promote_the_whole_stage() -> None:
    """The rule the user chose: only the new milestone gets detail."""
    payload = {
        "stages": [
            stage(4, "Existing light stage", [
                milestone(1, "Pre-existing milestone"),
                milestone(2, "Added through Edit Roadmap", tagged=[row("Ship the thing")]),
            ])
        ],
        "detailsCache": {},
    }

    out = await enrich_milestones_payload(
        payload, catalog_trajectory_id="", catalog_doc={}
    )

    old, added = out["stages"][0]["milestones"]

    assert added["taggedActivities"][0]["details"]
    assert added["description"] == "Added through Edit Roadmap description"

    # Untouched content still follows the light rule for its position.
    assert old["description"] == ""
    assert old["rationale"] == ""
    assert not any(r.get("details") for r in old.get("taggedActivities") or [])


@pytest.mark.asyncio
async def test_a_questionnaire_roadmap_is_unaffected() -> None:
    """Stages 1-2 detailed, 3+ light. Nothing here was authored by a refine."""
    payload = {
        "stages": [
            stage(1, "Foundation", [milestone(1, "First")]),
            stage(3, "Later stage", [milestone(1, "Third")]),
        ],
        "detailsCache": {},
    }

    out = await enrich_milestones_payload(
        payload, catalog_trajectory_id="", catalog_doc={}
    )

    detailed, light = out["stages"]
    assert detailed["milestones"][0]["description"] == "First description"
    assert light["milestones"][0]["description"] == ""
    assert light["milestones"][0]["rationale"] == ""
