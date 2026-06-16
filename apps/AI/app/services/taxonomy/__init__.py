"""Isolated career role taxonomy — tracks, levels, aliases."""

from .loader import (
    expand_aliases_for_text,
    expand_aliases_for_levels,
    get_taxonomy,
    load_taxonomy,
    lookup_level,
    normalize_role_token,
    resolve_profile_roles,
    reload_taxonomy,
)
from .types import LevelRecord, ResolvedRoles, TrackRecord

__all__ = [
    "LevelRecord",
    "ResolvedRoles",
    "TrackRecord",
    "expand_aliases_for_levels",
    "expand_aliases_for_text",
    "get_taxonomy",
    "load_taxonomy",
    "lookup_level",
    "normalize_role_token",
    "reload_taxonomy",
    "resolve_profile_roles",
]
