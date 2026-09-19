"""`seniority_rank` is one global band, shared by every track.

Before this suite, `seniority_rank` was `ordinal` for curated levels, and
`ordinal` restarts at 1 in every track -- so an Engineering Manager read as
exactly as senior as a fresh graduate and three rungs junior to a Principal
Engineer. Commit `7801aa3` made `filter_horizontal` bound by seniority, which
turned that track-local number into a load-bearing cross-track comparison.

These tests assert the band itself (the shipped JSON taxonomy and the migration
that writes the same values into Postgres), not any one consumer of it.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from app.services.taxonomy.loader import _parse_taxonomy_payload, get_level_by_id
from app.services.movement_classify import Movement, classify_movement

AI_ROOT = Path(__file__).resolve().parents[1]
TAXONOMY_PATH = AI_ROOT / "taxonomy" / "v1" / "taxonomy.json"
SQL_DIR = AI_ROOT.parents[1] / "infra" / "sql"
MIGRATION_014 = SQL_DIR / "014_role_level_seniority_rank.sql"
MIGRATION_016 = SQL_DIR / "016_role_level_seniority_global_band.sql"

# The approved band. Every curated level in the shipped taxonomy must sit on it.
#   1 entry/graduate  2 mid  3 senior  4 staff/lead
#   5 principal/senior manager  6 director  7 VP  8 C-level
BAND_MIN, BAND_MAX = 1, 8

# Placement is a judgement, so it is written out rather than computed. See
# docs/role-seniority-and-exec-levels-spec.md section 3 for the reasoning per level.
EXPECTED_CURATED_RANKS = {
    "product_ic_eng.sde_1": 1,
    "product_ic_eng.sde_2": 3,
    "product_ic_eng.sde_3": 4,
    "product_ic_eng.sde_4": 5,
    "engineering_management.em": 4,
    "product_management.pm": 3,
    "program_management.pmo": 3,
    "analytics_ic.analyst": 1,
    "analytics_ic.data_scientist": 2,
    "it_services_ic.systems_engineer": 1,
    "it_services_ic.product_engineer": 2,
}


@pytest.fixture(scope="module")
def taxonomy_json() -> dict:
    return json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def json_levels(taxonomy_json: dict) -> dict[str, dict]:
    return {
        lv["level_id"]: lv
        for tr in taxonomy_json["tracks"]
        for lv in tr["levels"]
    }


# --- the shipped JSON carries the band explicitly ---------------------------


def test_every_curated_level_declares_an_explicit_seniority_rank(
    json_levels: dict[str, dict],
) -> None:
    """No level may rely on a default. A default is how `ordinal` leaked in."""
    missing = sorted(
        lid for lid, lv in json_levels.items() if lv.get("seniority_rank") is None
    )
    assert missing == [], f"levels with no explicit seniority_rank: {missing}"


def test_every_seniority_rank_is_on_the_band(json_levels: dict[str, dict]) -> None:
    off_band = {
        lid: lv["seniority_rank"]
        for lid, lv in json_levels.items()
        if not BAND_MIN <= int(lv["seniority_rank"]) <= BAND_MAX
    }
    assert off_band == {}, f"off-band seniority_rank: {off_band}"


def test_curated_levels_carry_their_approved_ranks(
    json_levels: dict[str, dict],
) -> None:
    actual = {
        lid: int(json_levels[lid]["seniority_rank"])
        for lid in EXPECTED_CURATED_RANKS
        if lid in json_levels
    }
    assert actual == EXPECTED_CURATED_RANKS


def test_ordinal_is_still_a_per_track_allocation_key(taxonomy_json: dict) -> None:
    """`ordinal` must stay 1..N, unique within its track, and must NOT have been
    dragged onto the band by this change."""
    for tr in taxonomy_json["tracks"]:
        ordinals = [int(lv["ordinal"]) for lv in tr["levels"]]
        assert sorted(ordinals) == list(range(1, len(ordinals) + 1)), tr["track_id"]


def test_seniority_rank_is_not_ordinal_for_the_management_tracks(
    json_levels: dict[str, dict],
) -> None:
    """The regression in one line: the EM's rank must no longer equal its ordinal."""
    em = json_levels["engineering_management.em"]
    assert int(em["ordinal"]) == 1
    assert int(em["seniority_rank"]) == 4


# --- the comparisons that were wrong ----------------------------------------


def _load_shipped(taxonomy_json: dict) -> None:
    _parse_taxonomy_payload(json.loads(json.dumps(taxonomy_json)))


def test_engineering_manager_outranks_a_fresh_graduate(taxonomy_json: dict) -> None:
    _load_shipped(taxonomy_json)
    em = get_level_by_id("engineering_management.em")
    grad = get_level_by_id("product_ic_eng.sde_1")
    assert em is not None and grad is not None
    assert em.seniority_rank > grad.seniority_rank


def test_engineering_manager_is_level_with_staff_not_below_it(
    taxonomy_json: dict,
) -> None:
    """EM == Staff Engineer, EM < Principal Engineer. See spec section 3.1."""
    _load_shipped(taxonomy_json)
    em = get_level_by_id("engineering_management.em")
    staff = get_level_by_id("product_ic_eng.sde_3")
    principal = get_level_by_id("product_ic_eng.sde_4")
    assert em is not None and staff is not None and principal is not None
    assert em.seniority_rank == staff.seniority_rank
    assert em.seniority_rank < principal.seniority_rank


def test_product_and_program_manager_are_peers_of_a_senior_engineer(
    taxonomy_json: dict,
) -> None:
    _load_shipped(taxonomy_json)
    pm = get_level_by_id("product_management.pm")
    pmo = get_level_by_id("program_management.pmo")
    senior_swe = get_level_by_id("product_ic_eng.sde_2")
    assert pm is not None and pmo is not None and senior_swe is not None
    assert pm.seniority_rank == senior_swe.seniority_rank == pmo.seniority_rank


def test_a_junior_to_manager_move_is_not_a_lateral(taxonomy_json: dict) -> None:
    """Different tracks classify HORIZONTAL, but the seniority gap must be real:
    it is what `filter_horizontal`'s overshoot bound is computed from."""
    _load_shipped(taxonomy_json)
    grad = get_level_by_id("product_ic_eng.sde_1")
    em = get_level_by_id("engineering_management.em")
    assert classify_movement(grad, em) is Movement.HORIZONTAL
    assert em.seniority_rank - grad.seniority_rank == 3


def test_staff_to_engineering_manager_is_the_same_altitude(
    taxonomy_json: dict,
) -> None:
    _load_shipped(taxonomy_json)
    staff = get_level_by_id("product_ic_eng.sde_3")
    em = get_level_by_id("engineering_management.em")
    assert staff.seniority_rank == em.seniority_rank


# --- the loader no longer defaults a curated level to its ordinal -----------


def test_curated_level_without_an_explicit_rank_is_unknown_not_ordinal() -> None:
    """The JSON-path twin of the bug. An absent rank must read as unknown, which
    is what LevelRecord.seniority_rank already documents -- never as `ordinal`,
    which is track-local and would reinstate the defect in the fallback path."""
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


# --- the migrations ---------------------------------------------------------


def test_014_no_longer_derives_curated_seniority_from_ordinal() -> None:
    """014 has never run in production, so the wrong arm is DELETED rather than
    overridden: a fresh database stopped between 014 and 016 must not be able to
    receive track-local values at all."""
    text = re.sub(r"--[^\n]*", "", MIGRATION_014.read_text(encoding="utf-8")).lower()
    assert "seniority_rank = ordinal" not in text
    # The parts of 014 that were right are still there.
    assert "add column if not exists seniority_rank" in text
    assert "role_level_synthesis" in text


def test_016_sets_every_curated_rank_explicitly() -> None:
    text = MIGRATION_016.read_text(encoding="utf-8")
    stripped = re.sub(r"--[^\n]*", "", text).lower()
    assert "seniority_rank = ordinal" not in stripped
    for level_id, rank in EXPECTED_CURATED_RANKS.items():
        assert re.search(
            rf"\('{re.escape(level_id)}'\s*,\s*{rank}\)", stripped
        ), f"016 does not set {level_id} -> {rank}"


def test_016_is_re_runnable_and_corrects_an_already_wrong_row() -> None:
    """No `IS NULL` guard: 016 must overwrite the track-local values that 014
    already wrote into the local and staging databases, and must be safe to run
    twice."""
    stripped = re.sub(
        r"--[^\n]*", "", MIGRATION_016.read_text(encoding="utf-8")
    ).lower()
    assert "seniority_rank is null" not in stripped
    assert "update role_levels" in stripped
