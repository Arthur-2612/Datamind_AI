"""Rotas da API de datasets e da visão geral.

O upload responde 202 ("aceito"): o arquivo foi recebido, mas o
processamento continua em segundo plano. A interface consulta o dataset de
tempos em tempos até o status virar "ready" ou "failed".
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, File, Query, Request, UploadFile, status

from app.api.deps import UPLOAD_LIMIT, CurrentUser, DbSession, SettingsDep, verify_csrf
from app.core.errors import ErrorResponse
from app.infrastructure.storage import LocalStorage
from app.schemas.dataset import DatasetDetail, DatasetPreview, DatasetRead, OverviewStats
from app.services import datasets as service
from app.services.ingest import Limits

router = APIRouter(tags=["datasets"])

_ERRORS: dict[int | str, dict[str, object]] = {
    401: {"model": ErrorResponse},
    404: {"model": ErrorResponse},
}


def get_storage(request: Request) -> LocalStorage:
    storage: LocalStorage = request.app.state.storage
    return storage


StorageDep = Annotated[LocalStorage, Depends(get_storage)]


@router.post(
    "/projects/{project_id}/datasets",
    response_model=DatasetRead,
    status_code=status.HTTP_202_ACCEPTED,
    responses={
        **_ERRORS,
        413: {"model": ErrorResponse},
        415: {"model": ErrorResponse},
    },
    dependencies=[Depends(verify_csrf), Depends(UPLOAD_LIMIT)],
)
async def upload_dataset(
    project_id: uuid.UUID,
    file: Annotated[UploadFile, File(description="Arquivo CSV, XLSX, Parquet ou JSON")],
    request: Request,
    background: BackgroundTasks,
    user: CurrentUser,
    db: DbSession,
    storage: StorageDep,
    settings: SettingsDep,
) -> DatasetRead:
    dataset = await service.create_dataset(
        db,
        storage,
        user,
        project_id,
        file,
        settings.upload_max_bytes,
        max_unpacked_bytes=settings.xlsx_max_unpacked_bytes,
    )
    # Agenda o processamento para logo depois de a resposta ser enviada.
    limits = Limits(max_rows=settings.dataset_max_rows, max_columns=settings.dataset_max_columns)
    background.add_task(
        service.process_dataset, request.app.state.session_factory, storage, limits, dataset.id
    )
    return DatasetRead.model_validate(dataset)


@router.get("/projects/{project_id}/datasets", response_model=list[DatasetRead], responses=_ERRORS)
async def list_project_datasets(
    project_id: uuid.UUID, user: CurrentUser, db: DbSession
) -> list[DatasetRead]:
    items = await service.list_datasets(db, user, project_id)
    return [DatasetRead.model_validate(d) for d in items]


@router.get("/datasets", response_model=list[DatasetRead], responses=_ERRORS)
async def list_datasets(user: CurrentUser, db: DbSession) -> list[DatasetRead]:
    items = await service.list_datasets(db, user)
    return [DatasetRead.model_validate(d) for d in items]


@router.get("/datasets/{dataset_id}", response_model=DatasetDetail, responses=_ERRORS)
async def get_dataset(dataset_id: uuid.UUID, user: CurrentUser, db: DbSession) -> DatasetDetail:
    dataset = await service.get_dataset(db, user, dataset_id)
    return DatasetDetail.model_validate(dataset)


@router.get(
    "/datasets/{dataset_id}/preview",
    response_model=DatasetPreview,
    responses={**_ERRORS, 400: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
)
async def preview_dataset(
    dataset_id: uuid.UUID,
    user: CurrentUser,
    db: DbSession,
    storage: StorageDep,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    # Número da versão; sem ele, a versão atual.
    version: Annotated[int | None, Query(ge=1)] = None,
) -> DatasetPreview:
    return await service.read_preview(db, storage, user, dataset_id, offset, limit, version)


@router.delete(
    "/datasets/{dataset_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=_ERRORS,
    dependencies=[Depends(verify_csrf), Depends(UPLOAD_LIMIT)],
)
async def delete_dataset(dataset_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    await service.delete_dataset(db, user, dataset_id)


@router.get("/overview", response_model=OverviewStats, tags=["overview"], responses=_ERRORS)
async def overview(user: CurrentUser, db: DbSession) -> OverviewStats:
    projects, datasets, ready = await service.count_overview(db, user)
    recent = await service.list_datasets(db, user, limit=5)
    return OverviewStats(
        project_count=projects,
        dataset_count=datasets,
        ready_dataset_count=ready,
        recent_datasets=[DatasetRead.model_validate(d) for d in recent],
    )
