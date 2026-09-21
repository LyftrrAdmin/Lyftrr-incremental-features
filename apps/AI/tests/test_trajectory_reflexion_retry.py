"""The reflexion retry must keep its near-miss differentiation hints.

``_retry_generation_with_feedback`` called the back-compat
``retrieve_merged_paths``, which returns items only. The richer
``retrieve_merged_paths_with_context`` also carries ``near_miss_titles`` -- the
titles the movement filter rejected -- and the generation prompt labels them
"Near-miss catalog paths (for differentiation)". The retry is precisely the
case that needs them: it is re-generating because the first draft was judged
off-target, and ``merged`` is typically empty there (the filter emptied), so
``collect_near_miss_titles`` has nothing to read.
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any, Dict, List
from unittest.mock import AsyncMock, patch

import pytest

from app.services.bff_trajectory_catalog import MergedRetrieval, ProfileFields
from tests.conftest import make_trajectory_item


def _profile() -> ProfileFields:
    return ProfileFields(
        current_role="Marketing Analyst",
        target_role="Marketing Manager",
        industry="Marketing",
    )


async def _run_retry(retrieved: MergedRetrieval) -> Dict[str, Any]:
    """Run the retry against a stubbed world; return what it passed downstream."""
    from app.services.trajectory_reflexion import _retry_generation_with_feedback

    generated = make_trajectory_item(
        trajectory_id="traj_retry",
        title="Marketing Analyst to Marketing Manager",
        document={"is_generated": True},
    )
    seen: Dict[str, Any] = {}

    async def _fallback(_profile: Any, **kwargs: Any) -> List[Any]:
        seen["near_miss_titles"] = kwargs.get("near_miss_titles")
        seen["force_regenerate"] = kwargs.get("force_regenerate")
        return [(generated, 90.0)]

    with patch(
        "app.services.bff_trajectory_catalog.retrieve_merged_paths_with_context",
        new=AsyncMock(return_value=retrieved),
    ), patch(
        "app.services.bff_trajectory_catalog._try_llm_catalog_fallback",
        new=_fallback,
    ), patch(
        "app.services.bff_trajectory_catalog.compose_requested_and_catalog_cards",
        return_value=[{"pathName": "x"}],
    ), patch(
        # Realism is now decided one layer up (aspiration_realism_llm), which
        # wraps the deterministic scorer rather than replacing it. Stubbed here
        # for the same reason it always was: this test is about the retry's
        # near-miss hints, not about the reality check.
        "app.services.aspiration_realism_llm.decide_aspiration_realism",
        new=AsyncMock(return_value=SimpleNamespace()),
    ):
        await _retry_generation_with_feedback(_profile(), reason="off_target")

    return seen


@pytest.mark.asyncio
async def test_retry_passes_rejected_titles_when_the_filter_emptied() -> None:
    """Empty merged list: fall back to the rejected titles, capped at three.

    Mirrors ``_build_path_cards_with_merged``. With the old items-only call
    these titles never reached the retry at all and it regenerated blind.
    """
    seen = await _run_retry(
        MergedRetrieval(
            items=[],
            near_miss_titles=["Near A", "Near B", "Near C", "Near D"],
        )
    )
    assert seen["near_miss_titles"] == ["Near A", "Near B", "Near C"]
    assert seen["force_regenerate"] is True


@pytest.mark.asyncio
async def test_retry_prefers_merged_titles_when_the_filter_kept_rows() -> None:
    """Non-empty merged list: collect_near_miss_titles wins, as before."""
    kept = make_trajectory_item(trajectory_id="traj_kept", title="Kept Path")
    seen = await _run_retry(
        MergedRetrieval(items=[(kept, 80.0)], near_miss_titles=["Rejected Path"])
    )
    assert seen["near_miss_titles"] == ["Kept Path"]
