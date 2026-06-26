"""Tests for internal taxonomy resolve endpoint."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app
from app.services.taxonomy.loader import load_taxonomy_from_json
from app.services.taxonomy.role_level_skills_loader import load_role_level_skills_from_json


@pytest.fixture(autouse=True)
def _load_taxonomy() -> None:
    load_taxonomy_from_json()
    load_role_level_skills_from_json()


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("LYFTRR_INTERNAL_API_KEY", "test-internal-key")
    get_settings.cache_clear()
    return TestClient(app)


def test_resolve_profile_roles_requires_key(client: TestClient) -> None:
    res = client.post(
        "/internal/taxonomy/resolve-profile-roles",
        json={"current_role": "SDE-1", "target_role": "Staff Engineer", "skill_keys": []},
    )
    assert res.status_code == 401


def test_resolve_profile_roles_sde1_to_staff(client: TestClient) -> None:
    res = client.post(
        "/internal/taxonomy/resolve-profile-roles",
        headers={"X-Internal-Api-Key": "test-internal-key"},
        json={
            "current_role": "SDE-1",
            "target_role": "Staff Engineer",
            "skill_keys": [],
            "years_experience": 3,
            "resolve_target": True,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["current"]["level_id"] == "product_ic_eng.sde_1"
    assert body["target"]["track_id"] == "product_ic_eng"
    assert body["target"]["ordinal"] >= 3


def test_propose_alias_unresolved(client: TestClient) -> None:
    res = client.post(
        "/internal/taxonomy/propose-alias",
        headers={"X-Internal-Api-Key": "test-internal-key"},
        json={"title": "Chief Banana Officer", "skill_keys": []},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["action"] in ("propose_level", "none", "add_alias")
