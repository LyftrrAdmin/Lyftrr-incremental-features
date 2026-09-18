"""Level-id resolution for the catalog backfill."""

from __future__ import annotations

from app.services.taxonomy.loader import load_taxonomy_from_json
from scripts.backfill_trajectory_level_ids import resolve_row_level_ids


def test_resolves_known_titles_to_level_ids() -> None:
    load_taxonomy_from_json()
    start, target = resolve_row_level_ids("SDE-1", "Staff Engineer")
    assert start == "product_ic_eng.sde_1"
    assert target == "product_ic_eng.sde_3"


def test_unresolvable_titles_return_none_rather_than_guessing() -> None:
    load_taxonomy_from_json()
    start, target = resolve_row_level_ids("Chief Banana Officer", "Head of Bananas")
    assert start is None
    assert target is None
