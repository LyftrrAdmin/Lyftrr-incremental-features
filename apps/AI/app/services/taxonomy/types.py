from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal


RoleResolutionConfidence = Literal["high", "medium", "low"]
RoleResolutionMethod = Literal[
    "alias_exact",
    "alias_exact_normalized",
    "fuzzy_alias",
    "skill_overlap",
    "alias_plus_skill",
    "yoe_hint",
    # Not a resolver tier. The synchronous resolver never returns this: it is
    # set by the router's async synthesis stage after the resolver has already
    # returned an unresolved leg. It lives in this union because the leg it
    # produces is an ordinary resolved level from then on.
    "llm_synthesized",
    "unresolved",
]


@dataclass(frozen=True)
class TrackRecord:
    track_id: str
    display_name: str
    industry: str = ""
    function: str = ""
    #: True for LLM-synthesized tracks. Defaults False so every existing call
    #: site, fixture and JSON payload stays valid untouched, and a database that
    #: has not run 011 yet loads as entirely curated.
    is_synthetic: bool = False
    #: Ladder shape: "ic" | "management" | ... Open vocabulary on purpose -- a
    #: new ladder shape must not require a migration or a code change. Replaces
    #: the old is_management_track predicate, which was hardcoded to a single
    #: track_id and therefore False for every non-engineering ladder.
    ladder_kind: str = "ic"


@dataclass(frozen=True)
class LevelRecord:
    level_id: str
    track_id: str
    ordinal: int
    canonical_title: str
    aliases: tuple[str, ...] = field(default_factory=tuple)
    track: TrackRecord | None = None
    #: True for LLM-synthesized levels. Such a level is reachable only by exact
    #: normalized alias and by level_id hydration -- never by the fuzzy tier or
    #: skills ranking. See loader._parse_taxonomy_payload and
    #: role_resolution._rank_levels_by_skills.
    is_synthetic: bool = False
    #: Seniority on this ladder. Distinct from ``ordinal``, which is only an
    #: allocation counter for synthetic levels (see
    #: synthetic_level_writer._allocate_ordinal). None means unknown seniority:
    #: callers must skip seniority comparisons rather than fall back to
    #: ``ordinal``, which would reinstate the bug this field exists to fix.
    seniority_rank: int | None = None

    @property
    def function(self) -> str:
        return self.track.function if self.track else ""

    @property
    def ladder_kind(self) -> str:
        return self.track.ladder_kind if self.track else "ic"


@dataclass(frozen=True)
class ResolvedLevel:
    level: LevelRecord
    confidence: RoleResolutionConfidence
    method: RoleResolutionMethod
    score: float


@dataclass(frozen=True)
class ResolvedRoles:
    start: LevelRecord | None
    target: LevelRecord | None
    start_resolution: ResolvedLevel | None = None
    target_resolution: ResolvedLevel | None = None
