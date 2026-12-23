"""Rotas da API de datasets e da visão geral.

O upload responde 202 ("aceito"): o arquivo foi recebido, mas o
processamento continua em segundo plano. A interface consulta o dataset de
tempos em tempos até o status virar "ready" ou "failed".
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Path,
    Query,
    Request,
    UploadFile,
    status,
)

from app.api.deps import (
    ANALYSIS_LIMIT,
    UPLOAD_LIMIT,
    CurrentUser,
    DbSession,
    RequestLocale,
    SettingsDep,
    verify_csrf,
)
from app.core.errors import ErrorResponse
from app.i18n import Locale, localize
from app.infrastructure.storage import LocalStorage
from app.schemas.dataset import DatasetDetail, DatasetPreview, DatasetRead, OverviewStats
from app.schemas.dataset_version import DatasetVersionDetail, DatasetVersionRead, VersionCreate
from app.services import dataset_versions
from app.services import datasets as service
from app.services.ingest import Limits

router = APIRouter(tags=["datasets"])

_ERRORS: dict[int | str, dict[str, object]] = {
    401: {"model": ErrorResponse},
    404: {"model": ErrorResponse},
}


def _localized[M: DatasetRead | DatasetVersionRead](item: M, locale: Locale) -> M:
    """Mensagens do processamento e alertas do perfil no idioma pedido (ADR-0022).

    Os nomes de colunas dentro dos alertas são protegidos: só a frase muda.
    """
    if locale == "en":
        return item
    item = item.model_copy(deep=True)  # type: ignore[assignment]  # a cópia é do mesmo tipo
    if item.error_message:
        item.error_message = localize(item.error_message, locale)
    profile = getattr(item, "profile", None)
    if profile is not None:
        names = {column.name for column in profile.columns}
        for alert in profile.alerts:
            alert.message = localize(alert.message, locale, names)
    return item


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
    project_id: uuid.UUID, user: CurrentUser, db: DbSession, locale: RequestLocale
) -> list[DatasetRead]:
    items = await service.list_datasets(db, user, project_id)
    return [_localized(DatasetRead.model_validate(d), locale) for d in items]


@router.get("/datasets", response_model=list[DatasetRead], responses=_ERRORS)
async def list_datasets(
    user: CurrentUser, db: DbSession, locale: RequestLocale
) -> list[DatasetRead]:
    items = await service.list_datasets(db, user)
    return [_localized(DatasetRead.model_validate(d), locale) for d in items]


@router.get("/datasets/{dataset_id}", response_model=DatasetDetail, responses=_ERRORS)
async def get_dataset(
    dataset_id: uuid.UUID, user: CurrentUser, db: DbSession, locale: RequestLocale
) -> DatasetDetail:
    dataset = await service.get_dataset(db, user, dataset_id)
    return _localized(DatasetDetail.model_validate(dataset), locale)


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


# --- Versões e limpeza (ADR-0020) ---------------------------------------------


@router.get(
    "/datasets/{dataset_id}/versions",
    response_model=list[DatasetVersionRead],
    responses=_ERRORS,
)
async def list_versions(
    dataset_id: uuid.UUID, user: CurrentUser, db: DbSession, locale: RequestLocale
) -> list[DatasetVersionRead]:
    items = await dataset_versions.list_versions(db, user, dataset_id)
    return [_localized(DatasetVersionRead.from_version(v), locale) for v in items]


@router.get(
    "/datasets/{dataset_id}/versions/{number}",
    response_model=DatasetVersionDetail,
    responses=_ERRORS,
)
async def get_version(
    dataset_id: uuid.UUID,
    number: Annotated[int, Path(ge=1)],
    user: CurrentUser,
    db: DbSession,
    locale: RequestLocale,
) -> DatasetVersionDetail:
    version = await dataset_versions.get_version(db, user, dataset_id, number)
    return _localized(DatasetVersionDetail.from_version(version), locale)


@router.post(
    "/datasets/{dataset_id}/versions",
    response_model=DatasetVersionRead,
    status_code=status.HTTP_202_ACCEPTED,
    responses={**_ERRORS, 409: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
    # A limpeza usa o mesmo limite das análises (ADR-0019).
    dependencies=[Depends(verify_csrf), Depends(ANALYSIS_LIMIT)],
)
async def create_version(
    dataset_id: uuid.UUID,
    data: VersionCreate,
    request: Request,
    background: BackgroundTasks,
    user: CurrentUser,
    db: DbSession,
    storage: StorageDep,
    settings: SettingsDep,
) -> DatasetVersionRead:
    version = await dataset_versions.create_version(db, user, dataset_id, data, settings)
    background.add_task(
        dataset_versions.process_version, request.app.state.session_factory, storage, version.id
    )
    return DatasetVersionRead.from_version(version)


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
