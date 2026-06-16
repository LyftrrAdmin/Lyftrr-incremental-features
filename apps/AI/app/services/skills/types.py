"""Skills catalog records (canonical keys from Postgres ``skills`` table)."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class SkillRecord:
    key: str
    label: str
    category: str
    aliases: tuple[str, ...]
