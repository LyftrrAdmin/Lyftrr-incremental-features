"""Table-driven tests for title normalization, acronyms and seniority."""

from __future__ import annotations

import pytest

from app.services.taxonomy.title_normalizer import (
    ACRONYMS,
    SENIORITY_ORDINALS,
    expand_acronyms,
    normalize_title,
    strip_seniority,
)


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("SDE-1", "sde 1"),
        ("  Senior   Software Engineer ", "senior software engineer"),
        ("Tech Lead (IC)", "tech lead ic"),
        ("Sr. SDE-II", "sr sde ii"),
        ("Software Engineer / Developer", "software engineer developer"),
        ("", ""),
        (None, ""),
    ],
)
def test_normalize_title(raw: str | None, expected: str) -> None:
    assert normalize_title(raw) == expected


@pytest.mark.parametrize("token,expansion", sorted(ACRONYMS.items()))
def test_every_acronym_expands(token: str, expansion: str) -> None:
    assert expand_acronyms(token) == expansion
    assert expand_acronyms(token.upper()) == expansion


def test_acronyms_are_whole_token_only() -> None:
    # "ds" expands; "ads" and "dso" must not.
    assert expand_acronyms("ds") == "data scientist"
    assert expand_acronyms("ads ops") == "ads ops"
    assert expand_acronyms("dso") == "dso"


def test_acronym_expansion_keeps_surrounding_tokens() -> None:
    assert expand_acronyms("Senior SDE") == "senior software development engineer"
    assert expand_acronyms("SDE 2") == "software development engineer 2"


@pytest.mark.parametrize("phrase,ordinal", sorted(SENIORITY_ORDINALS.items()))
def test_every_seniority_phrase_is_recognised(phrase: str, ordinal: int) -> None:
    base, found = strip_seniority(f"{phrase} engineer")
    assert found == ordinal
    assert base == "engineer"


@pytest.mark.parametrize(
    "raw,expected_base,expected_rank",
    [
        ("Software Engineer I", "software engineer", 1),
        ("Software Engineer II", "software engineer", 2),
        ("SDE-3", "sde", 4),
        ("Principal Engineer", "engineer", 5),
        ("Entry Level Engineer", "engineer", 1),
        ("New Grad Developer", "developer", 1),
        # Only the first marker is removed — the remainder still matches the
        # "Staff Engineer" alias downstream.
        ("Senior Staff Engineer", "staff engineer", 3),
        ("Software Development Engineer", "software development engineer", None),
        ("Product Manager", "product manager", None),
    ],
)
def test_strip_seniority(raw: str, expected_base: str, expected_rank: int | None) -> None:
    """The second element is a rung on the GLOBAL 1-8 seniority band, not a
    track-local ordinal: "Staff" is 4 and "Principal" is 5 on that band."""
    assert strip_seniority(raw) == (expected_base, expected_rank)


def test_suffix_survives_stripping_so_adjacent_levels_stay_distinct() -> None:
    """The trap: raw "Software Engineer I"/"II" are near-identical strings.

    Fuzzy matching must run on the base, with the ordinal recovered separately —
    otherwise adjacent levels collapse into each other.
    """
    base_i, ord_i = strip_seniority("Software Engineer I")
    base_ii, ord_ii = strip_seniority("Software Engineer II")
    assert base_i == base_ii
    assert (ord_i, ord_ii) == (1, 2)


def test_pure_functions_have_no_state() -> None:
    first = strip_seniority("Senior Engineer")
    for _ in range(3):
        assert strip_seniority("Senior Engineer") == first
