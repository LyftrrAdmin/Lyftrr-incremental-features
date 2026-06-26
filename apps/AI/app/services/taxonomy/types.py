from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal


RoleResolutionConfidence = Literal["high", "medium", "low"]
RoleResolutionMethod = Literal[
    "alias_exact",
    "skill_overlap",
    "alias_plus_skill",
    "yoe_hint",
    "unresolved",
]


@dataclass(frozen=True)
class TrackRecord:
    track_id: str
    display_name: str
    industry: str = ""
    function: str = ""


@dataclass(frozen=True)
class LevelRecord:
    level_id: str
    track_id: str
    ordinal: int
    canonical_title: str
    aliases: tuple[str, ...] = field(default_factory=tuple)
    track: TrackRecord | None = None

    @property
    def function(self) -> str:
        return self.track.function if self.track else ""

    @property
    def is_management_track(self) -> bool:
        return self.track_id == "engineering_management"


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
