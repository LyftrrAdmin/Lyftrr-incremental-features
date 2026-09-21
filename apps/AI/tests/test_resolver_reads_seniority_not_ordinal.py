"""The resolver must not read `ordinal` as seniority either.

Two sites did: `_yoe_bonus` scored `abs(level.ordinal - yoe_hint)`, and
`_level_in_track_by_ordinal` picked the level whose `ordinal` equalled a
seniority token, falling back to the LAST level in the track. Both become live
hazards once a track holds exec levels: "Engineering Manager, 16 years" would
clamp to the highest ordinal in `engineering_management`, which is the CTO seat.

See docs/role-seniority-and-exec-levels-spec.md section 5.
"""

from __future__ import annotations

from app.services.taxonomy import role_resolution as rr
from app.services.taxonomy.loader import _parse_taxonomy_payload, get_level_by_id
from app.services.taxonomy.title_normalizer import SENIORITY_ORDINALS, strip_seniority

# A track whose `ordinal` (allocation order) deliberately disagrees with its
# `seniority_rank` (the band) -- exactly the shape the synthesis writer produces.
SCRAMBLED = {
    "version": "test",
    "tracks": [
        {
            "track_id": "mgmt",
            "display_name": "Management",
            "ladder_kind": "management",
            "levels": [
                # Allocated first, so ordinal 1, but the most senior rung.
                {"level_id": "mgmt.chief", "ordinal": 1, "seniority_rank": 8,
                 "canonical_title": "Chief Widget Officer", "aliases": ["CWO"]},
                {"level_id": "mgmt.manager", "ordinal": 2, "seniority_rank": 4,
                 "canonical_title": "Widget Manager"},
                {"level_id": "mgmt.director", "ordinal": 3, "seniority_rank": 6,
                 "canonical_title": "Director of Widgets"},
            ],
        }
    ],
}


def _load() -> None:
    import json

    _parse_taxonomy_payload(json.loads(json.dumps(SCRAMBLED)))


def test_seniority_ordinals_table_is_on_the_global_band() -> None:
    """The word table feeds the level picker, so it must speak the same band."""
    assert SENIORITY_ORDINALS["junior"] == 1
    assert SENIORITY_ORDINALS["senior"] == 3
    assert SENIORITY_ORDINALS["staff"] == 4
    assert SENIORITY_ORDINALS["principal"] == 5
    assert SENIORITY_ORDINALS["director"] == 6
    assert SENIORITY_ORDINALS["vp"] == 7
    assert max(SENIORITY_ORDINALS.values()) <= 8


def test_strip_seniority_returns_a_band_value() -> None:
    base, rank = strip_seniority("Principal Engineer")
    assert base == "engineer"
    assert rank == 5


def test_level_picker_selects_by_seniority_not_by_ordinal() -> None:
    _load()
    picked = rr._level_in_track_by_seniority("mgmt", 6)
    assert picked is not None
    assert picked.level_id == "mgmt.director"


def test_level_picker_never_falls_back_to_the_top_of_the_track() -> None:
    """The hazard in one line: a seniority hint of 5 must not reach the C-level
    seat just because no level sits exactly at 5. Nearest, ties to the LOWER
    rank -- over-promotion is the failure mode being removed."""
    _load()
    picked = rr._level_in_track_by_seniority("mgmt", 5)
    assert picked is not None
    assert picked.level_id == "mgmt.manager"


def test_level_picker_clamps_above_the_top_rather_than_wrapping() -> None:
    _load()
    picked = rr._level_in_track_by_seniority("mgmt", 99)
    assert picked is not None and picked.level_id == "mgmt.chief"
    picked = rr._level_in_track_by_seniority("mgmt", 1)
    assert picked is not None and picked.level_id == "mgmt.manager"


def test_level_picker_ignores_levels_with_unknown_seniority() -> None:
    _parse_taxonomy_payload(
        {
            "version": "test",
            "tracks": [
                {
                    "track_id": "t",
                    "display_name": "T",
                    "is_synthetic": True,
                    "levels": [
                        {"level_id": "t.known", "ordinal": 1, "seniority_rank": 3,
                         "canonical_title": "Known"},
                        # Synthetic + no rank -> unknown seniority.
                        {"level_id": "t.unknown", "ordinal": 2,
                         "canonical_title": "Unknown"},
                    ],
                }
            ],
        }
    )
    assert rr._level_in_track_by_seniority("t", 7).level_id == "t.known"


def test_yoe_bonus_scores_against_seniority_rank() -> None:
    """15+ years hints band 5. The chief seat (rank 8) must not collect the full
    bonus just because it happens to hold ordinal 1."""
    _load()
    chief = get_level_by_id("mgmt.chief")
    manager = get_level_by_id("mgmt.manager")
    assert chief is not None and manager is not None
    # Under the old `ordinal` reading: |1 - 5| = 4 for chief, |2 - 5| = 3 for
    # manager -- both far, and chief looked the junior of the two.
    assert rr._yoe_bonus(manager, 20) > rr._yoe_bonus(chief, 20)


def test_yoe_bonus_is_zero_when_seniority_is_unknown() -> None:
    _parse_taxonomy_payload(
        {
            "version": "test",
            "tracks": [
                {
                    "track_id": "t",
                    "display_name": "T",
                    "is_synthetic": True,
                    "levels": [
                        {"level_id": "t.x", "ordinal": 3, "canonical_title": "X"}
                    ],
                }
            ],
        }
    )
    rec = get_level_by_id("t.x")
    assert rec is not None and rec.seniority_rank is None
    assert rr._yoe_bonus(rec, 8) == 0.0


def test_years_of_experience_never_evidences_an_exec_rung() -> None:
    """Tenure is not scope: 30 years of experience does not make anyone a VP."""
    assert rr._yoe_ordinal_hint(30) <= 5
