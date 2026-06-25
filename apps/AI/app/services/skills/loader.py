"""Load skills catalog from Postgres or JSON fallback (mirrors backend skills-catalog.service)."""

from __future__ import annotations

import json
import logging
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

from ...config import get_settings
from .types import SkillRecord

log = logging.getLogger("app.skills")

_SKILLS: Dict[str, SkillRecord] = {}
_LOOKUP: Dict[str, str] = {}

# Same global aliases as apps/backend/src/services/skills-catalog.service.ts
_GLOBAL_SKILL_ALIASES: tuple[tuple[str, str], ...] = (
    ("node", "nodejs"),
    ("node js", "nodejs"),
    ("node.js", "nodejs"),
    ("reactjs", "react"),
    ("react.js", "react"),
    ("ts", "typescript"),
    ("js", "javascript"),
    ("go", "golang"),
    ("gcp", "cloud_gcp"),
    ("google cloud", "cloud_gcp"),
    ("google cloud platform", "cloud_gcp"),
    ("aws", "cloud_aws"),
    ("amazon web services", "cloud_aws"),
    ("machine learning", "machine_learning"),
    ("ml", "machine_learning"),
    ("data analytics", "data_analysis"),
    ("analytics", "data_analysis"),
    ("problem solving", "problem_solving"),
    ("critical thinking", "critical_thinking"),
    ("stakeholder management", "stakeholder_mgmt"),
    ("product manager", "product_management"),
    ("project manager", "project_management"),
    ("team management", "team_leadership"),
    ("leadership", "team_leadership"),
    ("e commerce", "ecommerce"),
    ("e-commerce", "ecommerce"),
    ("business development", "business_dev"),
    ("digital marketing", "marketing"),
    ("analytical thinking", "analytics_thinking"),
)


def _default_json_path() -> Path:
    return Path(__file__).resolve().parents[3] / "taxonomy" / "v1" / "skills.json"


def normalize_lookup_token(value: str) -> str:
    """Canonical token for alias/label → key resolution."""
    return re.sub(r"[^a-z0-9]+", "", (value or "").lower().strip())


def _build_lookup(records: Dict[str, SkillRecord]) -> Dict[str, str]:
    lookup: Dict[str, str] = {}

    def add(alias: str, skill_key: str) -> None:
        norm = normalize_lookup_token(alias)
        if norm:
            lookup.setdefault(norm, skill_key)

    for skill in records.values():
        add(skill.key, skill.key)
        add(skill.key.replace("_", " "), skill.key)
        add(skill.label, skill.key)
        for alias in skill.aliases:
            add(alias, skill.key)

    for alias, skill_key in _GLOBAL_SKILL_ALIASES:
        if skill_key in records:
            add(alias, skill_key)

    return lookup


def _parse_skills_payload(raw: dict[str, Any]) -> None:
    global _SKILLS, _LOOKUP
    _SKILLS = {}
    items = raw.get("skills") or []
    if not isinstance(items, list):
        return
    for row in items:
        if not isinstance(row, dict):
            continue
        key = str(row.get("key") or "").strip()
        if not key:
            continue
        label = str(row.get("label") or key)
        category = str(row.get("category") or "technical")
        aliases_raw = row.get("aliases") or []
        aliases = tuple(
            dict.fromkeys(
                str(a).strip() for a in aliases_raw if a and str(a).strip()
            )
        )
        _SKILLS[key] = SkillRecord(
            key=key,
            label=label,
            category=category,
            aliases=aliases,
        )
    _LOOKUP = _build_lookup(_SKILLS)
    log.info("skills loaded count=%s", len(_SKILLS))


def load_skills_from_json(path: Path | None = None) -> None:
    p = path or Path(get_settings().skills_json_path or _default_json_path())
    if not p.is_file():
        log.warning("skills json not found: %s", p)
        return
    raw = json.loads(p.read_text(encoding="utf-8"))
    if isinstance(raw, dict):
        _parse_skills_payload(raw)


async def load_skills_from_postgres(conn: Any) -> bool:
    """Load from shared ``skills`` table when populated."""
    try:
        rows = await conn.fetch(
            """
            SELECT key, label, category, aliases
            FROM skills
            WHERE is_active = true
            ORDER BY sort_order, label
            """
        )
        if not rows:
            return False
        payload = {
            "version": "postgres",
            "skills": [
                {
                    "key": str(r["key"]),
                    "label": str(r["label"]),
                    "category": str(r["category"] or "technical"),
                    "aliases": list(r["aliases"] or []),
                }
                for r in rows
            ],
        }
        _parse_skills_payload(payload)
        log.info("skills loaded from postgres count=%s", len(_SKILLS))
        return True
    except Exception:
        log.exception("skills postgres load failed")
        return False


async def load_skills(conn: Any | None = None) -> None:
    """Prefer Postgres when populated; else JSON file."""
    settings = get_settings()
    if settings.skills_source.lower() == "json":
        load_skills_from_json()
        return
    if conn is not None:
        loaded = await load_skills_from_postgres(conn)
        if loaded:
            return
    load_skills_from_json()


def reload_skills() -> None:
    load_skills_from_json()


def get_skill_by_key(key: str | None) -> SkillRecord | None:
    if not key:
        return None
    if not _SKILLS:
        load_skills_from_json()
    return _SKILLS.get(key)


def list_skill_keys() -> List[str]:
    """Return sorted canonical skill keys from the loaded catalog."""
    if not _SKILLS:
        load_skills_from_json()
    return sorted(_SKILLS.keys())


def lookup_skill_key(text: str) -> str | None:
    """Resolve free text, label, alias, or key → canonical skill key."""
    if not text or not str(text).strip():
        return None
    if not _LOOKUP:
        load_skills_from_json()
    raw = str(text).strip()
    norm = normalize_lookup_token(raw)
    if not norm:
        return None
    hit = _LOOKUP.get(norm)
    if hit is not None:
        return hit
    if raw in _SKILLS:
        return raw
    return None


def resolve_profile_skill_keys(raw_skills: List[str] | tuple[str, ...]) -> Set[str]:
    """Map profile skill strings (keys or labels) to canonical catalog keys."""
    out: Set[str] = set()
    for item in raw_skills:
        key = lookup_skill_key(str(item))
        if key:
            out.add(key)
    return out


def _skill_strings_from_role(role: Any) -> List[str]:
    if not isinstance(role, dict):
        return []
    out: List[str] = []
    for item in role.get("key_skills") or []:
        if isinstance(item, dict):
            if item.get("skill_key"):
                out.append(str(item["skill_key"]))
            if item.get("skill"):
                out.append(str(item["skill"]))
        elif isinstance(item, str) and item.strip():
            out.append(item.strip())
    return out


def catalog_skill_keys(document: dict[str, Any]) -> Set[str]:
    """Resolve all catalog skill mentions in a trajectory document to keys."""
    keys: Set[str] = set()
    for role_key in ("start_role", "target_role"):
        for text in _skill_strings_from_role(document.get(role_key)):
            resolved = lookup_skill_key(text)
            if resolved:
                keys.add(resolved)
    for stage in document.get("stages") or []:
        if not isinstance(stage, dict):
            continue
        for item in stage.get("skills_to_acquire") or []:
            if not isinstance(item, dict):
                continue
            for field in ("skill_key", "skill_name", "skill"):
                val = item.get(field)
                if val:
                    resolved = lookup_skill_key(str(val))
                    if resolved:
                        keys.add(resolved)
    return keys
