"""The management ladders run up to C-level, on the same track.

Seniority comparison and movement classification both require candidates to
share a `track_id`: `classify_movement` returns HORIZONTAL for ANY
`start.track_id != target.track_id` before it looks at seniority at all. A
standalone C-suite track would therefore make every promotion into it classify
HORIZONTAL and route it to `filter_horizontal` -- the path that had no seniority
bound at all until 7801aa3. So the exec levels EXTEND the existing management
ladders instead.

See docs/role-seniority-and-exec-levels-spec.md section 7.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from app.services.movement_classify import Movement, classify_movement
from app.services.taxonomy.loader import (
    _parse_taxonomy_payload,
    get_level_by_id,
    lookup_level,
)
from app.services.taxonomy.role_level_skills_loader import (
    get_level_skill_expectations,
    invalidate_role_level_skills_cache,
    load_role_level_skills_from_json,
)

AI_ROOT = Path(__file__).resolve().parents[1]
TAXONOMY_PATH = AI_ROOT / "taxonomy" / "v1" / "taxonomy.json"
LEVEL_SKILLS_PATH = AI_ROOT / "taxonomy" / "v1" / "role_level_skills.json"
MIGRATION_017 = AI_ROOT.parents[1] / "infra" / "sql" / "017_exec_role_levels.sql"

NEW_LEVELS = {
    "engineering_management.director": ("engineering_management", 2, 6, "Director of Engineering"),
    "engineering_management.vp_eng": ("engineering_management", 3, 7, "VP Engineering"),
    "engineering_management.cto": ("engineering_management", 4, 8, "Chief Technology Officer"),
    "product_management.director": ("product_management", 2, 6, "Director of Product"),
    "product_management.vp_product": ("product_management", 3, 7, "VP Product"),
    "product_management.cpo": ("product_management", 4, 8, "Chief Product Officer"),
}


@pytest.fixture(scope="module")
def taxonomy_json() -> dict:
    return json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))


@pytest.fixture(scope="module")
def json_levels(taxonomy_json: dict) -> dict[str, dict]:
    return {lv["level_id"]: lv for tr in taxonomy_json["tracks"] for lv in tr["levels"]}


@pytest.fixture
def shipped(taxonomy_json: dict) -> None:
    _parse_taxonomy_payload(json.loads(json.dumps(taxonomy_json)))
    invalidate_role_level_skills_cache()
    load_role_level_skills_from_json(LEVEL_SKILLS_PATH)


# --- the levels exist, on the right tracks, with the right numbers ----------


@pytest.mark.parametrize("level_id", sorted(NEW_LEVELS))
def test_each_exec_level_is_declared(level_id: str, json_levels: dict) -> None:
    track, ordinal, rank, title = NEW_LEVELS[level_id]
    lv = json_levels.get(level_id)
    assert lv is not None, f"{level_id} missing from taxonomy.json"
    assert lv["ordinal"] == ordinal
    assert lv["seniority_rank"] == rank
    assert lv["canonical_title"] == title


def test_exec_levels_sit_on_the_existing_management_tracks(
    taxonomy_json: dict,
) -> None:
    """Not a new `c_suite` track. Sharing the track is what keeps a promotion
    into the exec rungs VERTICAL rather than HORIZONTAL."""
    track_ids = {tr["track_id"] for tr in taxonomy_json["tracks"]}
    assert "c_suite" not in track_ids
    assert not any("exec" in t for t in track_ids)
    for level_id, (track, *_rest) in NEW_LEVELS.items():
        assert level_id.split(".")[0] == track


def test_ordinals_stay_a_dense_per_track_allocation_key(taxonomy_json: dict) -> None:
    for tr in taxonomy_json["tracks"]:
        ordinals = sorted(int(lv["ordinal"]) for lv in tr["levels"])
        assert ordinals == list(range(1, len(ordinals) + 1)), tr["track_id"]


def test_both_management_tracks_declare_ladder_kind_management(
    taxonomy_json: dict,
) -> None:
    """`product_management` carried ladder_kind='ic' and now holds Director, VP
    and CPO. movement_to_transition_type and aspiration_realism._is_step_down
    both read this."""
    kinds = {tr["track_id"]: tr.get("ladder_kind", "ic") for tr in taxonomy_json["tracks"]}
    assert kinds["engineering_management"] == "management"
    assert kinds["product_management"] == "management"
    # No management level was added here, so it is deliberately left alone.
    assert kinds["program_management"] == "ic"


# --- resolution -------------------------------------------------------------


@pytest.mark.parametrize(
    "title,expected",
    [
        ("Chief Technology Officer", "engineering_management.cto"),
        ("CTO", "engineering_management.cto"),
        ("VP Engineering", "engineering_management.vp_eng"),
        ("VP of Engineering", "engineering_management.vp_eng"),
        ("Director of Engineering", "engineering_management.director"),
        ("Engineering Director", "engineering_management.director"),
        ("Chief Product Officer", "product_management.cpo"),
        ("CPO", "product_management.cpo"),
        ("VP Product", "product_management.vp_product"),
        ("Director of Product", "product_management.director"),
        ("Head of Product", "product_management.director"),
    ],
)
def test_exec_titles_resolve(shipped: None, title: str, expected: str) -> None:
    lv = lookup_level(title)
    assert lv is not None, f"{title!r} did not resolve"
    assert lv.level_id == expected


# --- the comparison the whole change exists for -----------------------------


def test_a_cto_is_the_most_senior_thing_in_the_taxonomy(shipped: None) -> None:
    cto = get_level_by_id("engineering_management.cto")
    principal = get_level_by_id("product_ic_eng.sde_4")
    em = get_level_by_id("engineering_management.em")
    assert cto.seniority_rank == 8
    assert cto.seniority_rank > principal.seniority_rank > em.seniority_rank - 1
    assert cto.seniority_rank - em.seniority_rank == 4


def test_junior_engineer_to_cto_is_a_seven_rung_gap(shipped: None) -> None:
    """The S3 diagnostic in one assertion. Before this work CTO did not resolve
    at all, so identity fell back to title similarity and an 81% card was
    offered for a goal the same payload declared unrealistic."""
    junior = lookup_level("Junior Software Engineer")
    cto = lookup_level("Chief Technology Officer")
    assert junior is not None and cto is not None
    assert cto.seniority_rank - junior.seniority_rank == 7


def test_promotion_into_the_exec_rungs_is_vertical_not_horizontal(
    shipped: None,
) -> None:
    """The reason the exec levels extend the existing tracks. A standalone
    C-suite track would make each of these HORIZONTAL."""
    em = get_level_by_id("engineering_management.em")
    for target_id in (
        "engineering_management.director",
        "engineering_management.vp_eng",
        "engineering_management.cto",
    ):
        assert classify_movement(em, get_level_by_id(target_id)) is Movement.VERTICAL
    pm = get_level_by_id("product_management.pm")
    for target_id in (
        "product_management.director",
        "product_management.vp_product",
        "product_management.cpo",
    ):
        assert classify_movement(pm, get_level_by_id(target_id)) is Movement.VERTICAL


def test_the_exec_ladder_is_strictly_ordered(shipped: None) -> None:
    for track, ids in (
        ("engineering_management", ["em", "director", "vp_eng", "cto"]),
        ("product_management", ["pm", "director", "vp_product", "cpo"]),
    ):
        ranks = [get_level_by_id(f"{track}.{i}").seniority_rank for i in ids]
        assert ranks == sorted(ranks) and len(set(ranks)) == len(ranks), track


def test_years_of_experience_cannot_reach_an_exec_seat(shipped: None) -> None:
    """The regression `_level_in_track_by_seniority` guards. A very experienced
    engineering manager is still an engineering manager."""
    from app.services.taxonomy import role_resolution as rr

    picked = rr._level_in_track_by_seniority(
        "engineering_management", rr._yoe_ordinal_hint(30)
    )
    assert picked is not None
    assert picked.level_id == "engineering_management.em"


# --- readiness needs expectations -------------------------------------------


@pytest.mark.parametrize("level_id", sorted(NEW_LEVELS))
def test_each_exec_level_has_skill_expectations(shipped: None, level_id: str) -> None:
    """Without these the readiness leg returns None for anything targeting the
    level, and the three-leg score silently drops to identity alone."""
    exps = get_level_skill_expectations(level_id)
    assert exps, f"{level_id} has no role_level_skills expectations"
    assert sum(1 for e in exps if e.importance == "core") >= 2
    assert all(0 <= e.min_proficiency <= 3 for e in exps)


def test_expectations_rise_with_the_rung(shipped: None) -> None:
    def peak(level_id: str) -> int:
        return max(e.min_proficiency for e in get_level_skill_expectations(level_id))

    assert peak("engineering_management.cto") >= peak("engineering_management.em")
    assert peak("product_management.cpo") >= peak("product_management.pm")


def test_expectations_only_use_keys_from_the_skill_catalog(shipped: None) -> None:
    catalog = {
        s["key"]
        for s in json.loads(
            (AI_ROOT / "taxonomy" / "v1" / "skills.json").read_text(encoding="utf-8")
        )["skills"]
    }
    for level_id in NEW_LEVELS:
        for exp in get_level_skill_expectations(level_id):
            assert exp.skill_key in catalog, f"{level_id}: {exp.skill_key} not in catalog"


# --- the migration mirrors the JSON -----------------------------------------


def test_017_creates_every_level_the_json_declares() -> None:
    """The loader reads Postgres FIRST and falls back to the JSON, so a level
    present in only one of them is invisible in the environment that uses the
    other."""
    sql = MIGRATION_017.read_text(encoding="utf-8").lower()
    for level_id, (track, ordinal, rank, _title) in NEW_LEVELS.items():
        assert level_id in sql, level_id
        assert re.search(
            rf"'{re.escape(level_id)}'\s*,\s*'{re.escape(track)}'\s*,\s*{ordinal}\s*,",
            sql,
        ), f"017 does not insert {level_id} at ordinal {ordinal}"


def test_017_is_idempotent() -> None:
    sql = MIGRATION_017.read_text(encoding="utf-8").lower()
    assert sql.count("on conflict") >= 4
    assert "update role_tracks" in sql


def test_017_sets_product_management_to_a_management_ladder() -> None:
    sql = MIGRATION_017.read_text(encoding="utf-8").lower()
    assert "ladder_kind = 'management'" in sql
    assert "product_management" in sql


def test_017_seeds_expectations_for_every_new_level() -> None:
    sql = MIGRATION_017.read_text(encoding="utf-8").lower()
    body = sql.split("role_level_skills", 1)[-1]
    for level_id in NEW_LEVELS:
        assert level_id in body, f"017 seeds no role_level_skills for {level_id}"


def test_no_ceo_or_coo_level_was_invented(json_levels: dict) -> None:
    """Decision recorded in spec section 7.2: CEO/COO belong to no function
    ladder, would classify HORIZONTAL wherever they were placed, and their
    role_level_skills expectations would be invented rather than observed."""
    titles = {lv["canonical_title"].lower() for lv in json_levels.values()}
    assert "chief executive officer" not in titles
    assert "chief operating officer" not in titles
