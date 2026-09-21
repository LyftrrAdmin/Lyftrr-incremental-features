"""seniority_rank is a seniority; ordinal is an allocation counter."""

from __future__ import annotations

from app.services.taxonomy.loader import _parse_taxonomy_payload, get_level_by_id


def test_seniority_rank_is_read_independently_of_ordinal() -> None:
    """A synthetic track allocates ordinals in insertion order, so ordinal and
    seniority can disagree. The record must carry both, unmodified."""
    _parse_taxonomy_payload(
        {
            "version": "test",
            "tracks": [
                {
                    "track_id": "marketing_mgmt",
                    "display_name": "Marketing Management",
                    "function": "Marketing",
                    "is_synthetic": True,
                    "ladder_kind": "management",
                    "levels": [
                        # CMO was synthesized first, so it holds ordinal 1.
                        {
                            "level_id": "marketing_mgmt.cmo",
                            "ordinal": 1,
                            "seniority_rank": 5,
                            "canonical_title": "Chief Marketing Officer",
                        },
                        {
                            "level_id": "marketing_mgmt.manager",
                            "ordinal": 2,
                            "seniority_rank": 3,
                            "canonical_title": "Marketing Manager",
                        },
                    ],
                }
            ],
        }
    )
    cmo = get_level_by_id("marketing_mgmt.cmo")
    mgr = get_level_by_id("marketing_mgmt.manager")
    assert cmo is not None and mgr is not None
    # Ordinal says CMO is junior to Manager. Seniority says the opposite.
    assert cmo.ordinal < mgr.ordinal
    assert cmo.seniority_rank > mgr.seniority_rank


def test_curated_level_without_explicit_rank_is_unknown_not_ordinal() -> None:
    """INVERTED. This test previously asserted the opposite -- that a curated
    level with no explicit rank falls back to `ordinal` -- mirroring the arm of
    migration 014 that has since been deleted.

    That fallback was the same defect as 014's, in the JSON path: `ordinal` is
    per-track and restarts at 1 in every track, so it made an Engineering
    Manager read as senior as a fresh graduate. Every curated level in the
    shipped taxonomy now carries an explicit `seniority_rank` (migration 016 and
    taxonomy/v1/taxonomy.json), so the fallback protects nothing and only
    manufactures a wrong comparable. Absent means unknown.
    """
    _parse_taxonomy_payload(
        {
            "version": "test",
            "tracks": [
                {
                    "track_id": "t",
                    "display_name": "T",
                    "levels": [
                        {"level_id": "t.a", "ordinal": 2, "canonical_title": "A"}
                    ],
                }
            ],
        }
    )
    rec = get_level_by_id("t.a")
    assert rec is not None
    assert rec.ordinal == 2
    assert rec.seniority_rank is None


def test_synthetic_level_without_explicit_rank_is_none_not_ordinal() -> None:
    """For synthetic levels ordinal is an allocation counter, so absent
    seniority must stay unknown rather than silently becoming a comparable."""
    _parse_taxonomy_payload(
        {
            "version": "test",
            "tracks": [
                {
                    "track_id": "t",
                    "display_name": "T",
                    "is_synthetic": True,
                    "levels": [
                        {"level_id": "t.a", "ordinal": 7, "canonical_title": "A"}
                    ],
                }
            ],
        }
    )
    rec = get_level_by_id("t.a")
    assert rec is not None
    assert rec.seniority_rank is None
