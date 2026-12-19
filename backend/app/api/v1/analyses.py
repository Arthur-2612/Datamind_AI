"""Rotas da API de análises.

Criar uma análise responde 202: o plano e os cálculos acontecem em segundo
plano. A interface consulta a análise até o status sair de queued/planning/running.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Request, status

from app.analysis import engine
from app.api.deps import CurrentUser, DbSession, verify_csrf
from app.api.v1.datasets import StorageDep
from app.core.errors import ErrorResponse
from app.schemas.analysis import AnalysisCreate, AnalysisDetail, AnalysisRead
from app.services import analyses as service

router = APIRouter(tags=["analyses"])

_ERRORS: dict[int | str, dict[str, object]] = {
    401: {"model": ErrorResponse},
    404: {"model": ErrorResponse},
}


@router.post(
    "/datasets/{dataset_id}/analyses",
    response_model=AnalysisRead,
    status_code=status.HTTP_202_ACCEPTED,
    responses={**_ERRORS, 409: {"model": ErrorResponse}},
    dependencies=[Depends(verify_csrf)],
)
async def create_analysis(
    dataset_id: uuid.UUID,
    data: AnalysisCreate,
    request: Request,
    background: BackgroundTasks,
    user: CurrentUser,
    db: DbSession,
    storage: StorageDep,
) -> AnalysisRead:
    # None quando não há LLM configurado (ADR-0006): o template faz o plano.
    llm = request.app.state.analysis_llm
    analysis = await service.create_analysis(db, user, dataset_id, data, llm is not None)
    background.add_task(
        engine.run_analysis, request.app.state.session_factory, storage, llm, analysis.id
    )
    return AnalysisRead.model_validate(analysis)


@router.get("/datasets/{dataset_id}/analyses", response_model=list[AnalysisRead], responses=_ERRORS)
async def list_dataset_analyses(
    dataset_id: uuid.UUID, user: CurrentUser, db: DbSession
) -> list[AnalysisRead]:
    items = await service.list_analyses(db, user, dataset_id)
    return [AnalysisRead.model_validate(a) for a in items]


@router.get("/analyses", response_model=list[AnalysisRead], responses=_ERRORS)
async def list_analyses(user: CurrentUser, db: DbSession) -> list[AnalysisRead]:
    items = await service.list_analyses(db, user)
    return [AnalysisRead.model_validate(a) for a in items]


@router.get("/analyses/{analysis_id}", response_model=AnalysisDetail, responses=_ERRORS)
async def get_analysis(analysis_id: uuid.UUID, user: CurrentUser, db: DbSession) -> AnalysisDetail:
    analysis = await service.get_analysis(db, user, analysis_id)
    return AnalysisDetail.model_validate(analysis)


@router.post(
    "/analyses/{analysis_id}/cancel",
    response_model=AnalysisRead,
    responses={**_ERRORS, 409: {"model": ErrorResponse}},
    dependencies=[Depends(verify_csrf)],
)
async def cancel_analysis(analysis_id: uuid.UUID, user: CurrentUser, db: DbSession) -> AnalysisRead:
    analysis = await service.cancel_analysis(db, user, analysis_id)
    return AnalysisRead.model_validate(analysis)
