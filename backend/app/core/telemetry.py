"""OpenTelemetry opcional (ADR-0019).

Desligado por padrão. Liga sozinho quando ``OTEL_EXPORTER_OTLP_ENDPOINT`` tem
o endereço de um coletor (Jaeger, Grafana Tempo, ...), sem mudar código: as
requisições HTTP viram "spans" e cada análise e cada tarefa também.

Regra de privacidade: um span leva só ids, nomes de ferramentas, status e
durações. Nunca conteúdo de datasets, perguntas ou respostas do LLM. O ADK, por
padrão, grava o texto enviado ao LLM nos próprios spans; por isso esse
comportamento é desligado aqui, sempre, mesmo com a telemetria desligada.
"""

from __future__ import annotations

import os

from fastapi import FastAPI
from opentelemetry import trace
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor, SpanExporter

from app.core.config import Settings
from app.core.logging import get_logger

logger = get_logger("app.telemetry")

# Variáveis lidas pelo ADK a cada chamada ao LLM (google/adk/telemetry/context.py).
_ADK_CONTENT_IN_SPANS = "ADK_CAPTURE_MESSAGE_CONTENT_IN_SPANS"
_GENAI_CAPTURE_CONTENT = "OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT"

# Rotas que não viram span: health checks rodam a cada poucos segundos.
_EXCLUDED_URLS = "health/live,health/ready"


def keep_content_out_of_spans() -> None:
    """Impede o ADK de copiar prompts e respostas (com dados do usuário) nos spans."""
    os.environ[_ADK_CONTENT_IN_SPANS] = "false"
    os.environ[_GENAI_CAPTURE_CONTENT] = "NO_CONTENT"


def configure_telemetry(
    app: FastAPI, settings: Settings, exporter: SpanExporter | None = None
) -> TracerProvider | None:
    """Liga o OpenTelemetry se houver coletor configurado.

    ``exporter`` existe para os testes (um exportador em memória). Na
    aplicação, o exportador OTLP lê ``OTEL_EXPORTER_OTLP_ENDPOINT`` e as demais
    variáveis ``OTEL_*`` padrão do OpenTelemetry.
    """
    keep_content_out_of_spans()
    if exporter is None and not settings.otel_exporter_otlp_endpoint:
        return None

    if exporter is None:
        # Importado só quando usado: sem coletor, nada disso é carregado.
        from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter

        exporter = OTLPSpanExporter()

    from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor

    provider = TracerProvider(
        resource=Resource.create({"service.name": settings.otel_service_name})
    )
    provider.add_span_processor(BatchSpanProcessor(exporter))
    trace.set_tracer_provider(provider)
    FastAPIInstrumentor.instrument_app(app, tracer_provider=provider, excluded_urls=_EXCLUDED_URLS)
    logger.info("telemetry_enabled", service=settings.otel_service_name)
    return provider
