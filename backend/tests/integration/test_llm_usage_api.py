"""Tokens, custo estimado e orçamento do LLM numa análise (ADR-0019)."""

from __future__ import annotations

from typing import Any

import httpx
import pytest
from fastapi import FastAPI

from app.analysis import engine
from app.core.config import LlmPrice, Settings, get_settings
from tests.fake_llm import FakeLlm
from tests.integration.helpers import register
from tests.integration.test_analyses_api import _group_plan, detail, ready_dataset, start


async def run(api: httpx.AsyncClient, **extra: str) -> dict[str, Any]:
    await register(api)
    dataset_id = await ready_dataset(api)
    return await detail(api, (await start(api, dataset_id, **extra)).json()["id"])


@pytest.mark.asyncio
async def test_every_llm_call_is_counted(api: httpx.AsyncClient, app: FastAPI) -> None:
    app.state.analysis_llm = FakeLlm(plans=[_group_plan()], tokens=(1_000, 200))
    settings: Settings = app.state.settings
    settings.llm_prices = {"fake-model": LlmPrice(input=0.30, output=2.50)}

    analysis = await run(api, question="Preço?")

    # Plano + explicação do passo + resumo = 3 chamadas.
    assert analysis["llm_usage"] == {
        "calls": 3,
        "input_tokens": 3_000,
        "output_tokens": 600,
        "estimated_cost_usd": pytest.approx(0.0024),
    }
    assert analysis["llm_budget_tokens"] == get_settings().llm_max_tokens_per_analysis
    [step] = analysis["tasks"]
    assert step["llm_usage"]["calls"] == 1
    assert step["llm_usage"]["input_tokens"] == 1_000


@pytest.mark.asyncio
async def test_cost_is_unknown_without_a_price(api: httpx.AsyncClient, app: FastAPI) -> None:
    app.state.analysis_llm = FakeLlm(plans=[_group_plan()], tokens=(1_000, 200))

    analysis = await run(api, question="Preço?")

    assert analysis["llm_usage"]["input_tokens"] == 3_000
    assert analysis["llm_usage"]["estimated_cost_usd"] is None


@pytest.mark.asyncio
async def test_tokens_stay_unknown_when_the_provider_omits_them(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    app.state.analysis_llm = FakeLlm(plans=[_group_plan()], tokens=(None, None))

    usage = (await run(api, question="Preço?"))["llm_usage"]

    assert usage == {
        "calls": 3,
        "input_tokens": None,
        "output_tokens": None,
        "estimated_cost_usd": None,
    }


@pytest.mark.asyncio
async def test_no_usage_without_llm(api: httpx.AsyncClient) -> None:
    analysis = await run(api)
    assert analysis["llm_usage"] is None
    assert analysis["llm_budget_tokens"] is None
    assert analysis["tasks"][0]["llm_usage"] is None


@pytest.mark.asyncio
async def test_spent_budget_stops_llm_calls_but_keeps_results(
    api: httpx.AsyncClient, app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    # O plano sozinho gasta 1 100 tokens, mais que o orçamento de 1 000.
    budget = get_settings().model_copy(update={"llm_max_tokens_per_analysis": 1_000})
    monkeypatch.setattr(engine, "get_settings", lambda: budget)
    fake = FakeLlm(plans=[_group_plan()], tokens=(900, 200))
    app.state.analysis_llm = fake

    analysis = await run(api, question="Preço?")

    assert analysis["status"] == "completed"
    assert analysis["planner"] == "ai"  # o plano chegou antes de o orçamento acabar
    [step] = analysis["tasks"]
    assert step["result"]["tables"]  # a ferramenta rodou normalmente
    assert step["interpretation"] is None
    assert fake.interpreted == []  # o LLM não foi mais chamado
    assert fake.summary_calls == []
    assert analysis["report"]["summary_note"] == engine.BUDGET_SPENT.format(budget=1_000)
    assert analysis["llm_usage"]["calls"] == 1
