"""Ritmo dos pedidos ao LLM e repetição de recusas por limite (HTTP 429)."""

from __future__ import annotations

from collections.abc import AsyncGenerator

import pytest
from google.adk.models.base_llm import BaseLlm
from google.adk.models.llm_request import LlmRequest
from google.adk.models.llm_response import LlmResponse
from google.genai import types

from app.analysis.agents import MAX_RATE_LIMIT_RETRIES, AdkAnalysisLlm
from app.analysis.pacing import MAX_RETRY_SECONDS, RequestPacer, retry_delay
from app.analysis.results import Fact, ToolResult
from app.core.config import Settings


class QuotaError(Exception):
    """Como o erro do google-genai: tem ``code`` e a mensagem sugere a espera."""

    code = 429


class WrappedError(Exception):
    """Como o ADK, que embrulha o erro do provedor em outro."""


def quota_error(text: str = "Quota exceeded. Please retry in 39.879938079s.") -> Exception:
    try:
        raise QuotaError(text)
    except QuotaError as exc:
        try:
            raise WrappedError("resource exhausted") from exc
        except WrappedError as wrapped:
            return wrapped


class FlakyLlm(BaseLlm):
    """Modelo falso: cada item é um texto de resposta ou um erro a levantar."""

    model: str = "flaky-model"
    replies: list[str | Exception] = []  # noqa: RUF012
    calls: int = 0

    async def generate_content_async(
        self, llm_request: LlmRequest, stream: bool = False
    ) -> AsyncGenerator[LlmResponse, None]:
        self.calls += 1
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        yield LlmResponse(content=types.Content(role="model", parts=[types.Part(text=reply)]))


class FakeTime:
    """Relógio e sono falsos: o teste anda no tempo sem esperar de verdade."""

    def __init__(self) -> None:
        self.now = 0.0
        self.slept: list[float] = []

    def clock(self) -> float:
        return self.now

    async def sleep(self, seconds: float) -> None:
        self.slept.append(seconds)
        self.now += seconds


RESULT = ToolResult(facts=[Fact(label="Rows", value=3)])


def test_retry_delay_reads_the_wait_the_provider_suggests() -> None:
    assert retry_delay(quota_error()) == pytest.approx(39.879938079)
    assert retry_delay(quota_error("{'retryDelay': '12s'}")) == 12
    # Sem sugestão, a espera padrão; com sugestão enorme, o teto.
    assert retry_delay(quota_error("Too many requests")) == 20
    assert retry_delay(quota_error("Please retry in 900s.")) == MAX_RETRY_SECONDS


def test_other_errors_are_not_retried() -> None:
    assert retry_delay(ValueError("bad request")) is None
    assert retry_delay(TimeoutError()) is None


async def test_pacer_lets_only_n_requests_pass_per_minute() -> None:
    fake = FakeTime()
    pacer = RequestPacer(2, clock=fake.clock, sleep=fake.sleep)

    await pacer.wait()
    await pacer.wait()
    assert fake.slept == []
    await pacer.wait()  # a terceira espera o primeiro sair da janela de 60 s
    assert fake.slept == [60.0]

    fake.now += 30
    await pacer.wait()  # na janela só está o pedido de t=60: há vaga, sem esperar
    assert fake.slept == [60.0]


async def test_a_rate_limited_request_waits_and_is_retried() -> None:
    fake = FakeTime()
    model = FlakyLlm(replies=[quota_error(), "Three rows."], calls=0)
    llm = AdkAnalysisLlm(model, sleep=fake.sleep)

    text = await llm.interpret("data_engineer", "Rows", RESULT, None)

    assert text == "Three rows."
    assert model.calls == 2
    assert fake.slept == [pytest.approx(39.879938079)]


async def test_retries_stop_after_the_limit() -> None:
    fake = FakeTime()
    errors: list[str | Exception] = [quota_error() for _ in range(MAX_RATE_LIMIT_RETRIES + 1)]
    model = FlakyLlm(replies=errors, calls=0)
    llm = AdkAnalysisLlm(model, sleep=fake.sleep)

    with pytest.raises(WrappedError):
        await llm.interpret("data_engineer", "Rows", RESULT, None)
    assert model.calls == MAX_RATE_LIMIT_RETRIES + 1
    assert len(fake.slept) == MAX_RATE_LIMIT_RETRIES


async def test_other_errors_are_raised_at_once() -> None:
    fake = FakeTime()
    model = FlakyLlm(replies=[ValueError("bad request")], calls=0)
    llm = AdkAnalysisLlm(model, sleep=fake.sleep)

    with pytest.raises(ValueError, match="bad request"):
        await llm.interpret("data_engineer", "Rows", RESULT, None)
    assert model.calls == 1
    assert fake.slept == []


def test_requests_per_minute_setting(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_REQUESTS_PER_MINUTE", "")
    assert Settings().llm_requests_per_minute is None
    monkeypatch.setenv("LLM_REQUESTS_PER_MINUTE", "5")
    assert Settings().llm_requests_per_minute == 5
