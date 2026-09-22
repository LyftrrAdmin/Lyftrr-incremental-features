"""Resolve a Riser-invented stage's skill names onto the taxonomy.

A stage a Riser adds through Edit Roadmap has skills the LLM invented on the
spot -- "Agentic Workflows & Tool Calling (LangGraph / CrewAI)", "AI-Augmented
Development (Cursor/Windsurf)". None of those are literal taxonomy entries, and
``lookup_skill_key`` is exact/alias-only by design. Without resolution the
authoring path fails **silently**: ``format_stage_skills`` drops every
unresolved entry, ``derive_milestone_skills`` returns ``([], False)`` on an
empty allowed set, ``author_action_rows`` returns an empty fallback, and the
milestone renders the two placeholder strings again.

So this module is the ladder between the two: four deterministic steps, first
hit wins, and an honest empty result when none of them fire -- because emitting
a row keyed on an unrelated skill is worse than emitting no row at all.

Spec: .claude/specs/edit-roadmap/01.custom-stage-action-authoring.md section 6.3.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

from .bff_trajectory_catalog import ProfileFields
from .skills.loader import (
    get_skill_by_key,
    lookup_skill_key,
    resolve_profile_skill_keys,
)

#: Separators an LLM uses to pack several skills into one label. Parentheses are
#: included because "(LangGraph / CrewAI)" is a list of tools, not a qualifier.
_FRAGMENT_SPLIT = re.compile(r"[,/&()|+]|\band\b|\bor\b", flags=re.IGNORECASE)

#: How many keys one stage is allowed to contribute. Authoring prompts degrade
#: when the allowed-key set is large, and a stage with more than this is almost
#: always a fragment explosion rather than genuine breadth.
_MAX_KEYS = 6


def _raw_skill_names(stage: Dict[str, Any]) -> List[str]:
    """Stage skill labels as the refinement flow stores them (`{"name": ...}`)."""
    out: List[str] = []
    for item in stage.get("skills") or []:
        if isinstance(item, dict):
            name = str(item.get("name") or item.get("skillName") or "").strip()
        else:
            name = str(item).strip()
        if name:
            out.append(name)
    return out


def _label_for(key: str, fallback: str) -> str:
    record = get_skill_by_key(key)
    return record.label if record is not None else fallback


def _append(
    out: List[Tuple[str, str]],
    seen: set[str],
    key: Optional[str],
    display: str,
) -> None:
    if not key or key in seen:
        return
    seen.add(key)
    out.append((_label_for(key, display), key))


def _fragments(name: str) -> List[str]:
    return [part.strip() for part in _FRAGMENT_SPLIT.split(name) if part.strip()]


def resolve_stage_skill_keys(
    stage: Dict[str, Any],
    stages: List[Dict[str, Any]],
    profile: ProfileFields,
) -> List[Tuple[str, str]]:
    """Return (display_name, taxonomy_key) pairs. Empty list means do not author.

    Four steps, stopping at the first that yields at least one key:

    1. the stage's own skill names, resolved directly;
    2. comma/slash/ampersand/parenthesis fragments of those names;
    3. keys already resolved for the trajectory's *other* stages -- a coherent
       roadmap is a better prior than a global default;
    4. the Riser's own declared skills, which are taxonomy-valid by construction.

    Every returned key satisfies ``lookup_skill_key(key) == key``.
    """
    names = _raw_skill_names(stage)

    # Step 1 - exact, alias, or canonical key.
    out: List[Tuple[str, str]] = []
    seen: set[str] = set()
    for name in names:
        _append(out, seen, lookup_skill_key(name), name)
    if out:
        return out[:_MAX_KEYS]

    # Step 2 - split compound labels. Deterministic, no LLM.
    for name in names:
        for fragment in _fragments(name):
            _append(out, seen, lookup_skill_key(fragment), fragment)
    if out:
        return out[:_MAX_KEYS]

    # Step 3 - borrow from the rest of the roadmap.
    this_stage_name = str(stage.get("name") or "").strip().lower()
    for other in stages:
        if not isinstance(other, dict):
            continue
        if str(other.get("name") or "").strip().lower() == this_stage_name:
            continue
        for name in _raw_skill_names(other):
            _append(out, seen, lookup_skill_key(name), name)
    if out:
        return out[:_MAX_KEYS]

    # Step 4 - the Riser's declared skills. `resolve_profile_skill_keys` returns
    # a set, so sort it: an unordered result would make authoring output differ
    # between runs on identical input.
    for key in sorted(resolve_profile_skill_keys(list(profile.skills or ()))):
        _append(out, seen, key, key)

    # Step 5 - nothing resolved. Authoring is skipped rather than emitting rows
    # that would be dropped at insert.
    return out[:_MAX_KEYS]
