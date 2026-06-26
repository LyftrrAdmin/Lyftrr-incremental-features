"""Isolated career role taxonomy — tracks, levels, aliases, skill-based resolution."""

from .loader import (
    expand_aliases_for_text,
    expand_aliases_for_levels,
    get_taxonomy,
    load_taxonomy,
    lookup_level,
    normalize_role_token,
    reload_taxonomy,
    resolve_profile_roles,
    resolve_role_with_skills,
)
from .role_level_skills_loader import load_role_level_skills, reload_role_level_skills
from .types import LevelRecord, ResolvedLevel, ResolvedRoles, TrackRecord

__all__ = [
    "LevelRecord",
    "ResolvedLevel",
    "ResolvedRoles",
    "TrackRecord",
    "expand_aliases_for_levels",
    "expand_aliases_for_text",
    "get_taxonomy",
    "load_role_level_skills",
    "load_taxonomy",
    "lookup_level",
    "normalize_role_token",
    "reload_role_level_skills",
    "reload_taxonomy",
    "resolve_profile_roles",
    "resolve_role_with_skills",
]
