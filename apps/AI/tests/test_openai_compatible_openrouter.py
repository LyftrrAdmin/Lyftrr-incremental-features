"""OpenAI-compatible provider: OpenRouter privacy enforcement, retries, and the
error contract that lets FallbackChatProvider switch to Gemini.

HTTP is faked with httpx.MockTransport — no network, no OpenRouter key.
"""

from __future__ import annotations

import json
from typing import Callable, List

import httpx
import pytest

from app.llm.providers import openai_compatible as oc
from app.llm.providers.fallback import FallbackChatProvider
from app.llm.retry import ModelUnavailableError, RateLimitExceeded

OPENROUTER_BASE = "https://openrouter.ai/api"
MODEL = "deepseek/deepseek-v4.1-flash"
MESSAGES = [{"role": "user", "content": "hi"}]


def _ok(content: str = "hello") -> dict:
    return {"choices": [{"message": {"role": "assistant", "content": content}}]}


def _install(monkeypatch, handler: Callable[[httpx.Request], httpx.Response]) -> List[httpx.Request]:
    """Route every AsyncClient the provider creates through ``handler``;
    returns the list of captured requests."""
    seen: List[httpx.Request] = []
    real_client = httpx.AsyncClient

    def _handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    def _client(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(_handler)
        return real_client(*args, **kwargs)

    monkeypatch.setattr(oc.httpx, "AsyncClient", _client)
    return seen


def _provider(base: str = OPENROUTER_BASE, max_retries: int = 3) -> oc.OpenAICompatibleChatProvider:
    return oc.OpenAICompatibleChatProvider(
        base_url=base,
        model=MODEL,
        api_key="test-key",
        max_retries=max_retries,
        retry_initial_delay_s=0.0,
        retry_max_delay_s=0.0,
    )


# ─── Privacy enforcement ──────────────────────────────────────────────────


async def test_openrouter_requests_always_carry_zdr_and_no_data_collection(monkeypatch):
    seen = _install(monkeypatch, lambda r: httpx.Response(200, json=_ok("answer")))

    out = await _provider().complete(MESSAGES, temperature=0.2)

    assert out == "answer"
    assert len(seen) == 1
    assert str(seen[0].url) == "https://openrouter.ai/api/v1/chat/completions"
    body = json.loads(seen[0].content)
    assert body["provider"] == {"zdr": True, "data_collection": "deny"}
    assert body["model"] == MODEL
    assert body["temperature"] == 0.2
    assert seen[0].headers["Authorization"] == "Bearer test-key"


async def test_non_openrouter_hosts_get_no_provider_block(monkeypatch):
    seen = _install(monkeypatch, lambda r: httpx.Response(200, json=_ok()))

    await _provider(base="http://vllm.internal:8000").complete(MESSAGES)

    assert "provider" not in json.loads(seen[0].content)


@pytest.mark.parametrize(
    "url, expected",
    [
        ("https://openrouter.ai/api/v1/chat/completions", True),
        ("https://eu.openrouter.ai/api/v1/chat/completions", True),
        ("https://openrouter.ai.attacker.example/api", False),
        ("https://notopenrouter.ai/api", False),
        ("http://localhost:8000/v1/chat/completions", False),
    ],
)
def test_is_openrouter_url(url, expected):
    assert oc.is_openrouter_url(url) is expected


# ─── Error contract (what triggers the Gemini fallback) ────────────────────


async def test_no_eligible_provider_503_is_retried_then_unavailable(monkeypatch):
    # OpenRouter: "no available model provider that meets your routing requirements"
    seen = _install(
        monkeypatch,
        lambda r: httpx.Response(503, json={"error": {"code": 503, "message": "No provider meets requirements"}}),
    )

    with pytest.raises(ModelUnavailableError):
        await _provider(max_retries=3).complete(MESSAGES)
    assert len(seen) == 3


async def test_rate_limit_is_retried_then_rate_limit_exceeded(monkeypatch):
    seen = _install(monkeypatch, lambda r: httpx.Response(429, json={"error": {"code": 429, "message": "slow down"}}))

    with pytest.raises(RateLimitExceeded):
        await _provider(max_retries=2).complete(MESSAGES)
    assert len(seen) == 2


@pytest.mark.parametrize("status", [401, 402, 403, 404])
async def test_account_or_route_problems_fall_back_without_retrying(monkeypatch, status):
    seen = _install(monkeypatch, lambda r: httpx.Response(status, json={"error": {"code": status, "message": "x"}}))

    with pytest.raises(ModelUnavailableError):
        await _provider().complete(MESSAGES)
    assert len(seen) == 1


@pytest.mark.parametrize("status", [400, 422])
async def test_bad_request_propagates_without_fallback_or_retry(monkeypatch, status):
    seen = _install(monkeypatch, lambda r: httpx.Response(status, json={"error": {"code": status, "message": "bad"}}))

    with pytest.raises(oc.UpstreamError) as info:
        await _provider().complete(MESSAGES)
    assert not isinstance(info.value, (ModelUnavailableError, RateLimitExceeded))
    assert info.value.status_code == status
    assert len(seen) == 1


async def test_error_inside_200_body_is_not_treated_as_empty_answer(monkeypatch):
    seen = _install(
        monkeypatch,
        lambda r: httpx.Response(200, json={"error": {"code": 502, "message": "upstream model down"}}),
    )

    with pytest.raises(ModelUnavailableError):
        await _provider(max_retries=2).complete(MESSAGES)
    assert len(seen) == 2


async def test_mid_generation_error_choice_is_a_failure(monkeypatch):
    body = {"choices": [{"finish_reason": "error", "error": {"code": 502, "message": "cut off"}, "message": {"content": "partial"}}]}
    _install(monkeypatch, lambda r: httpx.Response(200, json=body))

    with pytest.raises(ModelUnavailableError):
        await _provider(max_retries=1).complete(MESSAGES)


async def test_transport_error_is_retried_then_unavailable(monkeypatch):
    def _boom(request):
        raise httpx.ConnectTimeout("timed out", request=request)

    seen = _install(monkeypatch, _boom)

    with pytest.raises(ModelUnavailableError):
        await _provider(max_retries=2).complete(MESSAGES)
    assert len(seen) == 2


async def test_transient_failure_then_success_returns_answer(monkeypatch):
    responses = iter([httpx.Response(502, json={"error": {"code": 502, "message": "down"}}), httpx.Response(200, json=_ok("recovered"))])
    _install(monkeypatch, lambda r: next(responses))

    assert await _provider(max_retries=3).complete(MESSAGES) == "recovered"


# ─── End to end with the fallback wrapper ─────────────────────────────────


class _FakeGemini:
    def __init__(self) -> None:
        self.calls = 0

    async def complete(self, messages, **kwargs):
        self.calls += 1
        return "gemini answer"


async def test_openrouter_unavailable_falls_back_to_gemini(monkeypatch):
    _install(monkeypatch, lambda r: httpx.Response(503, json={"error": {"code": 503, "message": "no ZDR endpoint"}}))
    gemini = _FakeGemini()
    chain = FallbackChatProvider(_provider(max_retries=1), gemini, primary_model=MODEL, fallback_model="gemini-3.1-flash-lite")

    assert await chain.complete(MESSAGES) == "gemini answer"
    assert gemini.calls == 1


async def test_bad_request_does_not_fall_back(monkeypatch):
    _install(monkeypatch, lambda r: httpx.Response(400, json={"error": {"code": 400, "message": "bad"}}))
    gemini = _FakeGemini()
    chain = FallbackChatProvider(_provider(max_retries=1), gemini, primary_model=MODEL, fallback_model="gemini-3.1-flash-lite")

    with pytest.raises(oc.UpstreamError):
        await chain.complete(MESSAGES)
    assert gemini.calls == 0
