"""Deterministic BARS ladders when LLM generation fails validation."""

from __future__ import annotations

from .schemas import BarsAnchor, BarsLadder, RoleProficiencyTarget


def fallback_bars_ladder(
    skill_key: str,
    skill_label: str,
    domain_track: str,
    *,
    role_proficiency_target: RoleProficiencyTarget | None = None,
) -> BarsLadder:
    """Safe default ladder — behavioral framing, no market facts."""
    label = skill_label or skill_key.replace("_", " ").title()
    track = (domain_track or "general").replace("_", " ")
    return BarsLadder(
        skill_key=skill_key.strip().lower(),
        skill_label=label,
        domain_track=domain_track,
        role_proficiency_target=role_proficiency_target,
        anchors=[
            BarsAnchor(
                level=1,
                statement=f"I can use {label} for basic tasks in a {track} context",
            ),
            BarsAnchor(
                level=2,
                statement=f"I can apply {label} independently on typical {track} projects",
            ),
            BarsAnchor(
                level=3,
                statement=f"I can guide others and handle complex {label} work in {track} settings",
            ),
        ],
        source_urls=[],
        cached=False,
        fallback_used=True,
        rephrased=False,
    )
