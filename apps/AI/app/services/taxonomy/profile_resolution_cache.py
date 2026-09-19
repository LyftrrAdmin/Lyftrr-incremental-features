"""Profile role resolution cache — match Node input hash and hydrate cached levels."""

from __future__ import annotations

import hashlib
import json
from typing import Any, Mapping, Optional

from .loader import get_level_by_id, lookup_level
from .role_resolution import resolve_profile_roles
from .types import LevelRecord, ResolvedLevel, ResolvedRoles


def compute_profile_input_hash(
    *,
    current_role: str,
    target_role: str,
    skill_keys: list[str],
    years_experience: int | None,
    resolve_target: bool,
    industry: str = "",
    professional_function: str = "",
    skill_proficiency: Mapping[str, int] | None = None,
) -> str:
    """Mirror Node ``computeRoleResolutionInputHash`` for cache validation.

    Node builds the payload with ``JSON.stringify`` over an object literal,
    which serialises in **insertion order** and does not sort keys. Python's
    ``sort_keys=True`` produced a different byte string, so the two digests
    never matched and the cache never hit. The key order below is therefore part
    of the cross-service contract -- changing it invalidates every cached
    resolution, and must be changed on both sides together.

    ``skill_proficiency`` is accepted but deliberately NOT hashed: the payload
    carries a constant ``{}`` for it. See the comment at the ``skillProficiency``
    entry below. Parity with Node holds for every field the payload contains --
    including this one, because both sides emit the same empty object.
    """
    ordered = [
        ("currentRole", (current_role or "").strip().lower()),
        ("targetRole", (target_role or "").strip().lower()),
        ("skillKeys", sorted(skill_keys)),
        # Hardcoded empty, NOT `skill_proficiency`. Node hardcodes this empty at
        # apps/backend/src/services/role-resolution.utils.ts:95, so hashing the
        # profile's real proficiency map here guarantees a permanent cache MISS
        # for exactly the users who carry an assessed BARS value -- the ones with
        # the most data. A miss is silent and uncounted. The parameter stays in
        # the signature because callers pass it and because it feeds
        # `resolve_profile_roles` on the miss path; it just must not reach the
        # digest. The two sides must start populating it together, in one
        # release, or not at all.
        ("skillProficiency", {}),
        ("yearsExperience", years_experience),
        ("resolveTarget", resolve_target),
        ("industry", (industry or "").strip().lower()),
        ("professionalFunction", (professional_function or "").strip().lower()),
    ]
    raw = (
        "{"
        + ",".join(
            # ensure_ascii=False is load-bearing for Node parity: JSON.stringify
            # emits raw non-ASCII characters, while Python's default escapes
            # them as \uXXXX, which would silently break the cache for any
            # non-ASCII role title, industry, function, or skill key.
            json.dumps(k, ensure_ascii=False)
            + ":"
            + json.dumps(v, ensure_ascii=False, separators=(",", ":"))
            for k, v in ordered
        )
        + "}"
    )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def _hydrate_from_level_id(level_id: str) -> LevelRecord | None:
    return get_level_by_id(level_id)


def resolve_roles_for_cached_profile(
    profile: Mapping[str, Any],
    *,
    skill_keys: tuple[str, ...],
    years_experience: int | None,
    resolve_target: bool = True,
    skill_proficiency: Mapping[str, int] | None = None,
) -> ResolvedRoles | None:
    """Return hydrated roles when cached level IDs match the input hash."""
    cached_current = profile.get("resolved_current_level_id")
    cached_target = profile.get("resolved_target_level_id")
    cached_hash = profile.get("role_resolution_input_hash")
    if not cached_hash or not cached_current:
        return None

    current_role = str(profile.get("current_role") or "")
    target_role = str(profile.get("target_role") or "")
    industry = str(profile.get("industry") or "")
    prof_fn = str(profile.get("professional_function") or profile.get("function") or "")

    expected_hash = compute_profile_input_hash(
        current_role=current_role,
        target_role=target_role,
        skill_keys=list(skill_keys),
        years_experience=years_experience,
        resolve_target=resolve_target,
        industry=industry,
        professional_function=prof_fn,
        skill_proficiency=skill_proficiency,
    )
    if expected_hash != cached_hash:
        return None

    start_lv = _hydrate_from_level_id(str(cached_current))
    if start_lv is None:
        return None

    target_lv: LevelRecord | None = None
    if resolve_target and cached_target:
        target_lv = _hydrate_from_level_id(str(cached_target))
        # Do not keep a cached level the title does not name (CFO → Systems Engineer).
        if target_lv is not None and target_role.strip() and lookup_level(target_role) is None:
            target_lv = None

    start_res = ResolvedLevel(
        level=start_lv,
        confidence="high",
        method="alias_exact",
        score=100.0,
    )
    target_res = (
        ResolvedLevel(
            level=target_lv,
            confidence="high",
            method="alias_exact",
            score=100.0,
        )
        if target_lv
        else None
    )
    return ResolvedRoles(
        start=start_lv,
        target=target_lv,
        start_resolution=start_res,
        target_resolution=target_res,
    )


def resolve_roles_with_cache(
    profile: Mapping[str, Any],
    *,
    skill_keys: tuple[str, ...],
    years_experience: int | None,
    resolve_target: bool = True,
    skill_proficiency: Mapping[str, int] | None = None,
) -> ResolvedRoles:
    cached = resolve_roles_for_cached_profile(
        profile,
        skill_keys=skill_keys,
        years_experience=years_experience,
        resolve_target=resolve_target,
        skill_proficiency=skill_proficiency,
    )
    if cached is not None:
        return cached
    return resolve_profile_roles(
        str(profile.get("current_role") or ""),
        str(profile.get("target_role") or "") if resolve_target else "",
        skill_keys=skill_keys,
        years_experience=years_experience,
        skill_proficiency=skill_proficiency,
        industry=str(profile.get("industry") or "") or None,
        professional_function=str(
            profile.get("professional_function") or profile.get("function") or ""
        )
        or None,
    )
