"""Rotas da API de análises.

Criar uma análise responde 202: o plano e os cálculos acontecem em segundo
plano. A interface consulta a análise até o status sair de queued/planning/running.
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Header, Query, Request, status
from fastapi.responses import StreamingResponse

from app.analysis import engine
from app.analysis.localize import localize_analysis, protected_columns, read_analysis
from app.analysis.plan import AnalysisType
from app.analysis.stream import StreamLimits, event_stream, parse_last_event_id
from app.api.deps import (
    ANALYSIS_LIMIT,
    CurrentUser,
    DbSession,
    RequestLocale,
    SettingsDep,
    verify_csrf,
)
from app.api.v1.datasets import StorageDep
from app.core.config import get_settings
from app.core.errors import ErrorResponse
from app.schemas.analysis import AnalysisCreate, AnalysisDetail, AnalysisRead, AnalysisStatus
from app.services import analyses as service

router = APIRouter(tags=["analyses"])

MAX_PAGE = 200  # maior página do histórico

_ERRORS: dict[int | str, dict[str, object]] = {
    401: {"model": ErrorResponse},
    404: {"model": ErrorResponse},
}


@router.post(
    "/datasets/{dataset_id}/analyses",
    response_model=AnalysisRead,
    status_code=status.HTTP_202_ACCEPTED,
    responses={**_ERRORS, 409: {"model": ErrorResponse}},
    dependencies=[Depends(verify_csrf), Depends(ANALYSIS_LIMIT)],
)
async def create_analysis(
    dataset_id: uuid.UUID,
    data: AnalysisCreate,
    request: Request,
    background: BackgroundTasks,
    user: CurrentUser,
    db: DbSession,
    storage: StorageDep,
    locale: RequestLocale,
) -> AnalysisRead:
    # None quando não há LLM configurado (ADR-0006): o template faz o plano.
    llm = request.app.state.analysis_llm
    analysis = await service.create_analysis(db, user, dataset_id, data, llm is not None, locale)
    background.add_task(
        engine.run_analysis, request.app.state.session_factory, storage, llm, analysis.id
    )
    return read_analysis(analysis, locale)


@router.get("/datasets/{dataset_id}/analyses", response_model=list[AnalysisRead], responses=_ERRORS)
async def list_dataset_analyses(
    dataset_id: uuid.UUID, user: CurrentUser, db: DbSession, locale: RequestLocale
) -> list[AnalysisRead]:
    items = await service.list_analyses(db, user, dataset_id)
    return [read_analysis(a, locale) for a in items]


@router.get("/analyses", response_model=list[AnalysisRead], responses=_ERRORS)
async def list_analyses(
    user: CurrentUser,
    db: DbSession,
    locale: RequestLocale,
    project_id: uuid.UUID | None = None,
    dataset_id: uuid.UUID | None = None,
    analysis_type: AnalysisType | None = None,
    # "status" já é o módulo de códigos HTTP do FastAPI; o nome na URL continua "status".
    status_filter: Annotated[AnalysisStatus | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE)] = service.RECENT_LIMIT,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[AnalysisRead]:
    """Análises do usuário, das mais novas para as mais antigas, com filtros opcionais."""
    filters = service.AnalysisFilters(
        project_id=project_id,
        dataset_id=dataset_id,
        analysis_type=analysis_type,
        status=status_filter,
        limit=limit,
        offset=offset,
    )
    items = await service.search_analyses(db, user, filters)
    return [read_analysis(a, locale) for a in items]


@router.get("/analyses/{analysis_id}", response_model=AnalysisDetail, responses=_ERRORS)
async def get_analysis(
    analysis_id: uuid.UUID,
    user: CurrentUser,
    db: DbSession,
    settings: SettingsDep,
    locale: RequestLocale,
) -> AnalysisDetail:
    analysis = await service.get_analysis(db, user, analysis_id)
    detail = await service.analysis_detail(db, analysis, settings)
    return localize_analysis(detail, locale, protected_columns(analysis.dataset_version.profile))


@router.post(
    "/analyses/{analysis_id}/cancel",
    response_model=AnalysisRead,
    responses={**_ERRORS, 409: {"model": ErrorResponse}},
    dependencies=[Depends(verify_csrf)],
)
async def cancel_analysis(
    analysis_id: uuid.UUID, user: CurrentUser, db: DbSession, locale: RequestLocale
) -> AnalysisRead:
    analysis = await service.cancel_analysis(db, user, analysis_id)
    return read_analysis(analysis, locale)


@router.get(
    "/analyses/{analysis_id}/events",
    response_class=StreamingResponse,
    responses={**_ERRORS, 200: {"content": {"text/event-stream": {}}}},
)
async def stream_events(
    analysis_id: uuid.UUID,
    request: Request,
    user: CurrentUser,
    db: DbSession,
    last_event_id: str | None = Header(default=None),
) -> StreamingResponse:
    """Eventos da análise em tempo real (SSE), continuando do ``Last-Event-ID``."""
    # A permissão é conferida antes de abrir o stream: análise alheia dá 404.
    analysis = await service.get_analysis(db, user, analysis_id)
    settings = get_settings()
    limits = StreamLimits(
        poll_seconds=settings.sse_poll_seconds,
        heartbeat_seconds=settings.sse_heartbeat_seconds,
        max_seconds=settings.sse_max_seconds,
    )
    stream = event_stream(
        request.app.state.session_factory,
        analysis.id,
        parse_last_event_id(last_event_id),
        limits,
        request.is_disconnected,
    )
    return StreamingResponse(
        stream,
        media_type="text/event-stream",
        # Sem cache e sem acumular no proxy: cada evento sai na hora.
        # "no-transform" também impede o gzip do servidor do Next.js, que
        # acumularia o stream inteiro antes de enviar.
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"},
    )
