"""Tests for rule-based LLM schema reflection."""

from __future__ import annotations

import json
from typing import Any, List, Optional, Tuple
from unittest.mock import AsyncMock

import pytest
from pydantic import BaseModel, Field, ValidationError

from app.services.llm_schema_reflect import (
    SchemaReflectionExhausted,
    complete_with_schema_reflection,
    format_validation_errors,
)


class _FocusPayload(BaseModel):
    actions: List[str] = Field(min_length=3, max_length=3)


def _parse_focus(text: str) -> Tuple[bool, Optional[dict], List[str]]:
    try:
        raw = json.loads(text)
        model = _FocusPayload.model_validate(raw)
        return True, model.model_dump(), []
    except (json.JSONDecodeError, ValidationError) as exc:
        if isinstance(exc, ValidationError):
            return False, None, format_validation_errors(exc)
        return False, None, [f"json: {exc}"]


class _SequencedChat:
    def __init__(self, responses: List[Any]) -> None:
        self._responses = list(responses)
        self.calls: List[List[dict]] = []

    async def complete(self, messages: List[dict], **kwargs: object) -> str:
        self.calls.append(messages)
        if not self._responses:
            raise AssertionError("unexpected complete() call")
        item = self._responses.pop(0)
        if isinstance(item, BaseException):
            raise item
        return str(item)


@pytest.mark.asyncio
async def test_reflect_succeeds_on_second_attempt() -> None:
    chat = _SequencedChat(
        [
            json.dumps({"actions": ["only-one"]}),
            json.dumps({"actions": ["a", "b", "c"]}),
        ]
    )
    value, meta = await complete_with_schema_reflection(
        chat,  # type: ignore[arg-type]
        [{"role": "system", "content": "sys"}, {"role": "user", "content": "pick 3"}],
        _parse_focus,
        max_reflect=2,
    )
    assert value["actions"] == ["a", "b", "c"]
    assert meta.reflected is True
    assert meta.attempts == 2
    assert len(chat.calls) == 2
    assert "Fix these validation errors" in chat.calls[1][-1]["content"]
    assert "actions" in chat.calls[1][-1]["content"]


@pytest.mark.asyncio
async def test_reflect_exhausted_raises() -> None:
    chat = _SequencedChat(
        [
            json.dumps({"actions": ["x"]}),
            json.dumps({"actions": ["y"]}),
            json.dumps({"actions": ["z"]}),
        ]
    )
    with pytest.raises(SchemaReflectionExhausted) as ei:
        await complete_with_schema_reflection(
            chat,  # type: ignore[arg-type]
            [{"role": "user", "content": "pick 3"}],
            _parse_focus,
            max_reflect=2,
        )
    assert ei.value.attempts == 3
    assert ei.value.errors
    assert len(chat.calls) == 3


@pytest.mark.asyncio
async def test_timeout_raises_immediately_without_further_reflect() -> None:
    chat = _SequencedChat([TimeoutError("LLM timeout")])
    with pytest.raises(TimeoutError):
        await complete_with_schema_reflection(
            chat,  # type: ignore[arg-type]
            [{"role": "user", "content": "pick 3"}],
            _parse_focus,
            max_reflect=2,
        )
    assert len(chat.calls) == 1


@pytest.mark.asyncio
async def test_rate_limit_message_raises_immediately() -> None:
    chat = _SequencedChat([ValueError("rate limit exceeded")])
    with pytest.raises(ValueError, match="rate limit"):
        await complete_with_schema_reflection(
            chat,  # type: ignore[arg-type]
            [{"role": "user", "content": "pick 3"}],
            _parse_focus,
            max_reflect=2,
        )
    assert len(chat.calls) == 1


@pytest.mark.asyncio
async def test_first_attempt_success_no_reflection() -> None:
    chat = _SequencedChat([json.dumps({"actions": ["a", "b", "c"]})])
    value, meta = await complete_with_schema_reflection(
        chat,  # type: ignore[arg-type]
        [{"role": "user", "content": "pick 3"}],
        _parse_focus,
        max_reflect=2,
    )
    assert value["actions"] == ["a", "b", "c"]
    assert meta.reflected is False
    assert meta.attempts == 1
    assert meta.validation_errors is None


def test_format_validation_errors_includes_field_paths() -> None:
    with pytest.raises(ValidationError) as ei:
        _FocusPayload.model_validate({"actions": ["one"]})
    lines = format_validation_errors(ei.value)
    assert lines
    assert any("actions" in line for line in lines)


@pytest.mark.asyncio
async def test_uses_async_mock_chat_provider() -> None:
    chat = AsyncMock()
    chat.complete = AsyncMock(return_value=json.dumps({"actions": ["a", "b", "c"]}))
    value, meta = await complete_with_schema_reflection(
        chat,
        [{"role": "user", "content": "x"}],
        _parse_focus,
        max_reflect=1,
    )
    assert value["actions"] == ["a", "b", "c"]
    assert meta.attempts == 1
    chat.complete.assert_awaited_once()
