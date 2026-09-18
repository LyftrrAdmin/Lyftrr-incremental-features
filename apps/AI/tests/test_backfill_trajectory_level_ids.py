"""Level-id resolution for the catalog backfill."""

from __future__ import annotations

from app.services.taxonomy.loader import load_taxonomy_from_json
from scripts.backfill_trajectory_level_ids import (
    resolve_row_level_ids,
    resolve_row_titles,
)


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


def test_none_title_resolves_to_none() -> None:
    load_taxonomy_from_json()
    start, target = resolve_row_level_ids(None, None)
    assert start is None
    assert target is None


def test_empty_string_title_resolves_to_none() -> None:
    load_taxonomy_from_json()
    start, target = resolve_row_level_ids("", "")
    assert start is None
    assert target is None


def test_whitespace_only_title_resolves_to_none() -> None:
    load_taxonomy_from_json()
    start, target = resolve_row_level_ids("   ", "\t\n")
    assert start is None
    assert target is None


def test_resolve_row_titles_falls_back_to_document_dict_when_columns_null() -> None:
    document = {
        "start_role": {"title": "SDE-1"},
        "target_role": {"title": "Staff Engineer"},
    }
    start_title, target_title = resolve_row_titles(None, None, document)
    assert start_title == "SDE-1"
    assert target_title == "Staff Engineer"


def test_resolve_row_titles_falls_back_to_document_json_string() -> None:
    document = (
        '{"start_role": {"title": "SDE-1"}, '
        '"target_role": {"title": "Staff Engineer"}}'
    )
    start_title, target_title = resolve_row_titles(None, None, document)
    assert start_title == "SDE-1"
    assert target_title == "Staff Engineer"


def test_resolve_row_titles_prefers_column_title_over_document() -> None:
    document = {
        "start_role": {"title": "SDE-1"},
        "target_role": {"title": "Staff Engineer"},
    }
    start_title, target_title = resolve_row_titles(
        "Column Start", "Column Target", document
    )
    assert start_title == "Column Start"
    assert target_title == "Column Target"


def test_resolve_row_titles_handles_missing_or_invalid_document() -> None:
    assert resolve_row_titles(None, None, None) == (None, None)
    assert resolve_row_titles(None, None, "not json") == (None, None)
    assert resolve_row_titles(None, None, {}) == (None, None)


def test_seeded_row_titles_resolve_end_to_end_through_taxonomy() -> None:
    """A row shaped like seed_trajectories.py rows (document only, no title
    columns) must still resolve level ids once titles are coalesced."""
    load_taxonomy_from_json()
    document = {
        "start_role": {"title": "SDE-1"},
        "target_role": {"title": "Staff Engineer"},
    }
    start_title, target_title = resolve_row_titles(None, None, document)
    start, target = resolve_row_level_ids(start_title, target_title)
    assert start == "product_ic_eng.sde_1"
    assert target == "product_ic_eng.sde_3"
