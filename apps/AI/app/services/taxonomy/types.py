from __future__ import annotations

from dataclasses import dataclass, field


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
class ResolvedRoles:
    start: LevelRecord | None
    target: LevelRecord | None
