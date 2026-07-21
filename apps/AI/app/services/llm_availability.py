"""Shared LLM availability check for BFF enrichment paths."""

from __future__ import annotations

from ..config import get_settings


def llm_available() -> bool:
    """True when chat provider is configured for real completions (not mock)."""
    return (get_settings().llm_chat_provider or "mock").lower() != "mock"
