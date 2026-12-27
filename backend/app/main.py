"""Ponto de entrada da API: ``create_app`` monta a aplicação FastAPI."""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.routing import APIRoute
from sqlalchemy.exc import SQLAlchemyError

from app.analysis import engine as analysis_engine
from app.analysis.agents import AdkAnalysisLlm, resolve_model
from app.api import health
from app.api.deps import api_rate_limit
from app.api.health import HealthCheck
from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.core.errors import ErrorResponse, register_error_handlers
from app.core.logging import configure_logging, get_logger
from app.core.middleware import (
    REQUEST_ID_HEADER,
    OriginSecretMiddleware,
    RequestContextMiddleware,
    SecurityHeadersMiddleware,
)
from app.core.security import PasswordHasher
from app.core.telemetry import configure_telemetry
from app.database.session import create_engine, create_session_factory, ping_database
from app.infrastructure.mailer import create_mailer
from app.infrastructure.rate_limit import RateLimiter
from app.infrastructure.redis import create_redis
from app.infrastructure.storage import create_storage
from app.services.datasets import fail_interrupted
from app.services.retention import retention_loop

logger = get_logger("app.main")


def _operation_id(route: APIRoute) -> str:
    """Stable, readable operation ids (``auth_login``) for generated API clients."""
    prefix = route.tags[0] if route.tags else "default"
    return f"{prefix}_{route.name}"


def create_app(settings: Settings | None = None) -> FastAPI:
    """Monta a aplicação: serviços compartilhados, middlewares e rotas.

    A ordem de leitura é a ordem em que tudo acontece:
    1. configurações e logs;
    2. conexões (banco e Redis) e serviços guardados em ``app.state``;
    3. tratamento de erros e middlewares;
    4. rotas.
    O que roda ao ligar e desligar o servidor está em ``_lifespan``.
    """
    settings = settings or get_settings()
    configure_logging(settings.log_level, json_output=settings.log_json)

    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        docs_url=f"{settings.api_prefix}/docs",
        redoc_url=None,
        openapi_url=f"{settings.api_prefix}/openapi.json",
        lifespan=_lifespan,
        generate_unique_id_function=_operation_id,
        responses={
            422: {"model": ErrorResponse, "description": "Validation error"},
            429: {"model": ErrorResponse, "description": "Rate limit reached"},
            500: {"model": ErrorResponse, "description": "Unexpected error"},
        },
    )
    _add_services(app, settings)
    register_error_handlers(app)
    _add_middlewares(app, settings)
    app.state.tracer_provider = configure_telemetry(app, settings)

    app.include_router(health.router)
    app.include_router(
        api_router, prefix=settings.api_prefix, dependencies=[Depends(api_rate_limit)]
    )
    return app


def _add_services(app: FastAPI, settings: Settings) -> None:
    """Cria uma vez os objetos que todas as requisições usam.

    Ficam em ``app.state`` e as rotas os recebem pelas dependências
    (``app/api/deps.py``).
    """
    engine = create_engine(settings)
    redis = create_redis(settings)
    app.state.settings = settings
    app.state.engine = engine
    app.state.session_factory = create_session_factory(engine)
    app.state.redis = redis
    app.state.rate_limiter = RateLimiter(redis)
    app.state.password_hasher = PasswordHasher(settings)
    app.state.mailer = create_mailer(settings)
    app.state.storage = create_storage(settings)
    # LLM para planejar e explicar análises; None quando não há modelo e chave.
    model = resolve_model(settings)
    app.state.analysis_llm = (
        AdkAnalysisLlm(model, requests_per_minute=settings.llm_requests_per_minute)
        if model is not None
        else None
    )

    async def check_database() -> None:
        await ping_database(engine)

    async def check_redis() -> None:
        await redis.ping()

    # Usadas pelo /ready para dizer se o banco e o Redis respondem.
    health_checks: dict[str, HealthCheck] = {"database": check_database, "redis": check_redis}
    app.state.health_checks = health_checks


def _add_middlewares(app: FastAPI, settings: Settings) -> None:
    # Ordem: o último adicionado roda primeiro. Assim o RequestContext (id da
    # requisição) envolve tudo, e o CORS fica mais perto das rotas.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["content-type", "x-csrf-token", REQUEST_ID_HEADER, "idempotency-key"],
        expose_headers=[REQUEST_ID_HEADER],
    )
    if settings.origin_secret is not None:
        app.add_middleware(OriginSecretMiddleware, secret=settings.origin_secret.get_secret_value())
    app.add_middleware(SecurityHeadersMiddleware, hsts=settings.is_production)
    app.add_middleware(RequestContextMiddleware)


@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
    """O que roda ao ligar (antes do ``yield``) e ao desligar (depois)."""
    settings: Settings = app.state.settings
    await _mark_interrupted_work(app)
    # Retenção periódica dentro da API (não há worker separado, ADR-0019).
    retention: asyncio.Task[None] | None = None
    if settings.retention_interval_hours > 0:
        retention = asyncio.create_task(
            retention_loop(app.state.session_factory, app.state.storage, settings)
        )
    logger.info("app_started", environment=settings.environment.value)
    try:
        yield
    finally:
        if retention is not None:
            retention.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await retention
        await app.state.redis.aclose()
        await app.state.engine.dispose()
        if app.state.tracer_provider is not None:
            # Envia os spans que ainda estão na fila antes de desligar.
            app.state.tracer_provider.shutdown()
        logger.info("app_stopped")


async def _mark_interrupted_work(app: FastAPI) -> None:
    """Marca como falhos os datasets e análises que a última parada interrompeu.

    Eles não são retomados (ADR-0014): o usuário reenvia. Se o banco ainda não
    estiver pronto (ou sem migrações), a API sobe mesmo assim: o /ready mostra
    o problema, e a limpeza fica para o próximo início.
    """
    jobs = [
        ("datasets", fail_interrupted),
        ("analyses", analysis_engine.fail_interrupted),
    ]
    for kind, mark_failed in jobs:
        try:
            count = await mark_failed(app.state.session_factory)
        except (SQLAlchemyError, OSError):
            logger.warning(f"interrupted_{kind}_check_skipped", exc_info=True)
            continue
        if count:
            logger.warning(f"{kind}_marked_interrupted", count=count)
