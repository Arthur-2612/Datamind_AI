"""OpenTelemetry opcional: desligado por padrão e sem dados do usuário nos spans."""

from __future__ import annotations

import os
from collections.abc import Iterator

import httpx
import pytest
from fastapi import FastAPI
from opentelemetry import trace
from opentelemetry.sdk.trace import ReadableSpan, TracerProvider
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from opentelemetry.util._once import Once

from app.analysis.agents import AdkAnalysisLlm
from app.analysis.results import Fact, ToolResult
from app.core.config import Settings
from app.core.telemetry import configure_telemetry
from app.main import create_app
from tests.fake_llm import FakeLlm
from tests.integration.helpers import register
from tests.integration.test_analyses_api import _group_plan, detail, ready_dataset, start
from tests.unit.test_analysis_agents import scripted

SECRET = "Norte"  # um valor do dataset de teste que não pode aparecer nos spans


def _reset_global_provider() -> None:
    # O OpenTelemetry só aceita definir o provedor global uma vez por processo;
    # nos testes voltamos ao estado inicial antes e depois de cada um.
    trace._TRACER_PROVIDER_SET_ONCE = Once()  # type: ignore[attr-defined]
    trace._TRACER_PROVIDER = None  # type: ignore[attr-defined]


@pytest.fixture
def exporter(
    app: FastAPI, settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> Iterator[InMemorySpanExporter]:
    # Quem liga o OpenTelemetry costuma ligar também estas variáveis, que
    # fazem o ADK copiar prompts e respostas nos spans. A configuração da
    # aplicação precisa vencer: dados do usuário nunca vão para a telemetria.
    monkeypatch.setenv("OTEL_SEMCONV_STABILITY_OPT_IN", "gen_ai_latest_experimental")
    monkeypatch.setenv("OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT", "SPAN_AND_EVENT")
    monkeypatch.setenv("ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS", "true")
    _reset_global_provider()
    memory = InMemorySpanExporter()
    app.state.tracer_provider = configure_telemetry(app, settings, exporter=memory)
    yield memory
    _reset_global_provider()


def finished(app: FastAPI, memory: InMemorySpanExporter) -> list[ReadableSpan]:
    provider: TracerProvider = app.state.tracer_provider
    provider.force_flush()
    return list(memory.get_finished_spans())


def attribute_text(spans: list[ReadableSpan]) -> str:
    return " ".join(str(value) for span in spans for value in (span.attributes or {}).values())


def test_telemetry_is_off_by_default(settings: Settings) -> None:
    app = create_app(settings)
    assert app.state.tracer_provider is None
    # Mesmo desligada, o ADK é proibido de copiar prompts nos spans.
    assert os.environ["ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS"] == "false"


@pytest.mark.asyncio
async def test_requests_and_analyses_become_spans_without_user_data(
    api: httpx.AsyncClient, app: FastAPI, exporter: InMemorySpanExporter
) -> None:
    app.state.analysis_llm = FakeLlm(plans=[_group_plan()])
    await register(api)
    dataset_id = await ready_dataset(api)
    analysis = await detail(
        api, (await start(api, dataset_id, question="Which region sells most?")).json()["id"]
    )

    spans = finished(app, exporter)
    names = {span.name for span in spans}
    assert "analysis.run" in names
    assert "analysis.task" in names
    assert any(span.attributes and span.attributes.get("http.route") for span in spans)

    [run] = [span for span in spans if span.name == "analysis.run"]
    assert run.attributes is not None
    assert run.attributes["analysis.id"] == analysis["id"]
    assert run.attributes["analysis.status"] == "completed"
    [step] = [span for span in spans if span.name == "analysis.task"]
    assert step.attributes is not None
    assert step.attributes["task.tool"] == "group_summary"
    assert step.attributes["task.status"] == "completed"

    text = attribute_text(spans)
    assert SECRET not in text
    assert "Which region" not in text


@pytest.mark.asyncio
async def test_adk_spans_carry_no_prompt_or_answer(
    app: FastAPI, exporter: InMemorySpanExporter
) -> None:
    llm = scripted(f"{SECRET} has the highest price.")
    result = ToolResult(facts=[Fact(label=f"Top region {SECRET}", value=50)])

    await AdkAnalysisLlm(llm).interpret("data_analyst", "Price by region", result, None)

    spans = finished(app, exporter)
    assert spans  # o ADK criou spans próprios (agente, chamada ao modelo)
    assert SECRET not in attribute_text(spans)
