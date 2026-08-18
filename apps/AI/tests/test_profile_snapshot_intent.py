"""Profile snapshot fields used as AI inputs."""

from __future__ import annotations

from app.internal_trajectory_schemas import ProfileSnapshot
from app.services.bff_trajectory_catalog import profile_from_body


def test_profile_snapshot_accepts_intent_fields() -> None:
    snap = ProfileSnapshot.model_validate(
        {
            "current_role": "SDE-1",
            "target_role": "Staff Engineer",
            "professional_function": "Software Engineering",
            "movement_type": "grow_in_track",
            "salary_dip_comfort": "not_at_all",
        }
    )
    assert snap.professional_function == "Software Engineering"
    assert snap.movement_type == "grow_in_track"
    assert snap.salary_dip_comfort == "not_at_all"


def test_profile_from_body_forwards_intent_fields() -> None:
    fields = profile_from_body(
        {
            "current_role": "SDE-1",
            "target_role": "Staff Engineer",
            "professional_function": "Software Engineering",
            "movement_type": "switch_careers",
            "salary_dip_comfort": "short_term",
        }
    )
    assert fields.professional_function == "Software Engineering"
    assert fields.movement_type == "switch_careers"
    assert fields.salary_dip_comfort == "short_term"
