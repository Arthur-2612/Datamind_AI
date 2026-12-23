"""FastAPI application factory."""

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
    RequestContextMiddleware,
    SecurityHeadersMiddleware,
)
from app.core.security import PasswordHasher
from app.core.telemetry import configure_telemetry
from app.database.session import create_engine, create_session_factory, ping_database
from app.infrastructure.mailer import create_mailer
from app.infrastructure.rate_limit import RateLimiter
from app.infrastructure.redis import create_redis
from app.infrastructure.storage import LocalStorage
from app.services.datasets import fail_interrupted
from app.services.retention import retention_loop

logger = get_logger("app.main")


def _operation_id(route: APIRoute) -> str:
    """Stable, readable operation ids (``auth_login``) for generated API clients."""
    prefix = route.tags[0] if route.tags else "default"
    return f"{prefix}_{route.name}"


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level, json_output=settings.log_json)

    engine = create_engine(settings)
    redis = create_redis(settings)

    async def check_database() -> None:
        await ping_database(engine)

    async def check_redis() -> None:
        await redis.ping()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        # Datasets que estavam sendo processados quando a API desligou não serão
        # retomados (ADR-0014); marcamos como falhos para o usuário reenviar.
        # Se o banco ainda não estiver pronto (ou sem migrações), a API sobe
        # mesmo assim: o /ready mostra o problema, e a limpeza fica para o
        # próximo início.
        try:
            interrupted = await fail_interrupted(app.state.session_factory)
        except (SQLAlchemyError, OSError):
            logger.warning("interrupted_datasets_check_skipped", exc_info=True)
        else:
            if interrupted:
                logger.warning("datasets_marked_interrupted", count=interrupted)
        try:
            stopped = await analysis_engine.fail_interrupted(app.state.session_factory)
        except (SQLAlchemyError, OSError):
            logger.warning("interrupted_analyses_check_skipped", exc_info=True)
        else:
            if stopped:
                logger.warning("analyses_marked_interrupted", count=stopped)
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
            await redis.aclose()
            await engine.dispose()
            if app.state.tracer_provider is not None:
                # Envia os spans que ainda estão na fila antes de desligar.
                app.state.tracer_provider.shutdown()
            logger.info("app_stopped")

    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        docs_url=f"{settings.api_prefix}/docs",
        redoc_url=None,
        openapi_url=f"{settings.api_prefix}/openapi.json",
        lifespan=lifespan,
        generate_unique_id_function=_operation_id,
        responses={
            422: {"model": ErrorResponse, "description": "Validation error"},
            429: {"model": ErrorResponse, "description": "Rate limit reached"},
            500: {"model": ErrorResponse, "description": "Unexpected error"},
        },
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.session_factory = create_session_factory(engine)
    app.state.redis = redis
    app.state.rate_limiter = RateLimiter(redis)
    app.state.password_hasher = PasswordHasher(settings)
    app.state.mailer = create_mailer(settings)
    app.state.storage = LocalStorage(settings.storage_root)
    # LLM para planejar e explicar análises; None quando não há modelo e chave.
    model = resolve_model(settings)
    app.state.analysis_llm = (
        AdkAnalysisLlm(model, requests_per_minute=settings.llm_requests_per_minute)
        if model is not None
        else None
    )
    health_checks: dict[str, HealthCheck] = {"database": check_database, "redis": check_redis}
    app.state.health_checks = health_checks

    register_error_handlers(app)

    # Middleware order: the last added runs first.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["content-type", "x-csrf-token", REQUEST_ID_HEADER, "idempotency-key"],
        expose_headers=[REQUEST_ID_HEADER],
    )
    app.add_middleware(SecurityHeadersMiddleware, hsts=settings.is_production)
    app.add_middleware(RequestContextMiddleware)

    app.state.tracer_provider = configure_telemetry(app, settings)

    app.include_router(health.router)
    app.include_router(
        api_router, prefix=settings.api_prefix, dependencies=[Depends(api_rate_limit)]
    )
    return app
