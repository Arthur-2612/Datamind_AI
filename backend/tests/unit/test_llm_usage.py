"""Soma de tokens e custo estimado das chamadas ao LLM (ADR-0019)."""

from __future__ import annotations

from dataclasses import dataclass

import pytest

from app.analysis.usage import TokenUsage, summarize
from app.core.config import LlmPrice, Settings


@dataclass
class Call:
    model: str
    input_tokens: int | None
    output_tokens: int | None


PRICES = {"model-a": LlmPrice(input=0.30, output=2.50), "model-b": LlmPrice(input=1, output=4)}


def test_no_calls_means_no_usage() -> None:
    assert summarize([], PRICES) is None


def test_tokens_and_cost_are_added_up() -> None:
    summary = summarize([Call("model-a", 1_000, 200), Call("model-b", 2_000, 100)], PRICES)

    assert summary is not None
    assert summary.calls == 2
    assert summary.input_tokens == 3_000
    assert summary.output_tokens == 300
    # (1000 x 0.30 + 200 x 2.50 + 2000 x 1 + 100 x 4) / 1 000 000
    assert summary.estimated_cost_usd == pytest.approx(0.0032)


def test_unknown_tokens_are_never_shown_as_a_partial_total() -> None:
    summary = summarize([Call("model-a", 1_000, 200), Call("model-a", None, None)], PRICES)

    assert summary is not None
    assert summary.calls == 2
    assert summary.input_tokens is None
    assert summary.output_tokens is None
    assert summary.estimated_cost_usd is None


def test_cost_needs_a_price_for_every_model() -> None:
    summary = summarize([Call("model-a", 10, 10), Call("unpriced", 10, 10)], PRICES)

    assert summary is not None
    assert summary.input_tokens == 20
    assert summary.estimated_cost_usd is None


def test_budget_counts_only_known_tokens() -> None:
    assert TokenUsage("m", 100, 20, duration_ms=1).total == 120
    assert TokenUsage("m", None, None, duration_ms=1).total == 0


def test_prices_are_read_from_the_environment_as_json(monkeypatch: pytest.MonkeyPatch) -> None:
    assert Settings().llm_prices == {}
    monkeypatch.setenv("LLM_PRICES", '{"gemini-x": {"input": 0.3, "output": 2.5}}')
    assert Settings().llm_prices == {"gemini-x": LlmPrice(input=0.3, output=2.5)}
    monkeypatch.setenv("LLM_PRICES", "")
    assert Settings().llm_prices == {}
