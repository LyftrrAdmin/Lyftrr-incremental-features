"""Regression tests for the internal per-request model-override mechanism.

Guards against two ways this could quietly break:
  1. An override leaking across requests/tests (the ContextVar must reset).
  2. get_chat_provider() ignoring an active override and always returning the
     globally-configured default.
"""

from app.llm.model_registry import (
    SELECTABLE_CHAT_MODELS,
    get_active_model_override,
    use_model_override,
)


def test_no_override_by_default():
    assert get_active_model_override() is None


def test_use_model_override_activates_and_resets():
    assert get_active_model_override() is None
    with use_model_override("gemini-2.5-flash"):
        active = get_active_model_override()
        assert active is not None
        assert active.key == "gemini-2.5-flash"
        assert active.provider == "vertex"
        assert active.model == "gemini-2.5-flash"
    # Must not leak past the `with` block.
    assert get_active_model_override() is None


def test_use_model_override_with_none_is_a_no_op():
    with use_model_override(None):
        assert get_active_model_override() is None


def test_unknown_model_key_raises():
    import pytest

    with pytest.raises(ValueError):
        with use_model_override("not-a-real-model"):
            pass


def test_gemini_3_5_flash_choice_registered():
    choice = SELECTABLE_CHAT_MODELS["gemini-3.5-flash"]
    assert choice.provider == "vertex"
    assert choice.model == "gemini-3.5-flash"


def test_gemini_3_8_flash_choice_registered():
    # The production primary must be selectable in the Model Lab too.
    choice = SELECTABLE_CHAT_MODELS["gemini-3.8-flash"]
    assert choice.provider == "vertex"
    assert choice.model == "gemini-3.8-flash"


def test_get_chat_provider_uses_active_override(monkeypatch):
    from app.llm import factory

    built = {}

    def fake_build(choice):
        built["choice"] = choice
        return object()

    monkeypatch.setattr(factory, "_build_chat_provider_for_choice", fake_build)
    monkeypatch.setattr(factory, "maybe_wrap_traced_chat", lambda p: p)

    with use_model_override("gemini-2.5-flash"):
        provider = factory.get_chat_provider()

    assert built["choice"].key == "gemini-2.5-flash"
    assert provider is not None
