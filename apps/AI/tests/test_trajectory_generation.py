"""Tests for LLM trajectory document finalization."""

from __future__ import annotations

from app.services.trajectory_generation import _finalize_document


def _minimal_doc(**overrides) -> dict:
    base = {
        "title": "A to B",
        "start_role": {"title": "Role A"},
        "target_role": {"title": "Role B"},
        "stages": [{"stage_number": 1, "title": "Stage 1"}],
        "transition_type": "vertical_growth",
    }
    base.update(overrides)
    return base


def test_finalize_coerces_invalid_transition_type() -> None:
    doc = _minimal_doc(transition_type="not_a_real_type")
    out = _finalize_document(doc, "traj_gen_test01")
    assert out["transition_type"] == "horizontal_pivot"


def test_finalize_keeps_allowed_transition_type() -> None:
    doc = _minimal_doc(transition_type="ic_to_management")
    out = _finalize_document(doc, "traj_gen_test02")
    assert out["transition_type"] == "ic_to_management"
