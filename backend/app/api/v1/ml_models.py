"""Rotas do registro de modelos (ADR-0018)."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Query, UploadFile, status

from app.api.deps import (
    PREDICTION_LIMIT,
    CurrentUser,
    DbSession,
    RequestLocale,
    SettingsDep,
    verify_csrf,
)
from app.api.v1.analyses import MAX_PAGE
from app.api.v1.datasets import StorageDep
from app.core.errors import ErrorResponse
from app.i18n import Locale, localize
from app.schemas.ml_model import (
    BatchPredictionResult,
    ModelRead,
    PredictionRequest,
    PredictionResult,
)
from app.services import ml_models as service
from app.services import predictions

router = APIRouter(tags=["models"])


def _localized(model: ModelRead, locale: Locale) -> ModelRead:
    """Nomes das métricas e do algoritmo no idioma pedido (ADR-0022)."""
    if locale == "en":
        return model
    model = model.model_copy(deep=True)
    model.algorithm = localize(model.algorithm, locale)
    for metric in model.metrics:
        metric.name = localize(metric.name, locale)
    return model


def _warnings[R: PredictionResult | BatchPredictionResult](
    result: R, locale: Locale, columns: list[str]
) -> R:
    """Avisos da previsão traduzidos; os nomes das colunas ficam como estão."""
    result.warnings = [localize(w, locale, columns) for w in result.warnings]
    return result


_ERRORS: dict[int | str, dict[str, object]] = {
    401: {"model": ErrorResponse},
    404: {"model": ErrorResponse},
}


@router.get("/models", response_model=list[ModelRead], responses=_ERRORS)
async def list_models(
    user: CurrentUser,
    db: DbSession,
    locale: RequestLocale,
    project_id: uuid.UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[ModelRead]:
    items = await service.list_models(db, user, project_id, limit, offset)
    return [_localized(ModelRead.model_validate(m), locale) for m in items]


@router.get("/models/{model_id}", response_model=ModelRead, responses=_ERRORS)
async def get_model(
    model_id: uuid.UUID, user: CurrentUser, db: DbSession, locale: RequestLocale
) -> ModelRead:
    model = ModelRead.model_validate(await service.get_model(db, user, model_id))
    return _localized(model, locale)


@router.delete(
    "/models/{model_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=_ERRORS,
    dependencies=[Depends(verify_csrf)],
)
async def delete_model(
    model_id: uuid.UUID, user: CurrentUser, db: DbSession, storage: StorageDep
) -> None:
    await service.delete_model(db, storage, user, model_id)


@router.post(
    "/models/{model_id}/predict",
    response_model=PredictionResult,
    responses={**_ERRORS, 409: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
    dependencies=[Depends(verify_csrf), Depends(PREDICTION_LIMIT)],
)
async def predict(
    model_id: uuid.UUID,
    data: PredictionRequest,
    user: CurrentUser,
    db: DbSession,
    storage: StorageDep,
    locale: RequestLocale,
) -> PredictionResult:
    """Previsão de um registro. Nada é gravado: repetir dá o mesmo resultado."""
    result = await predictions.predict_record(db, storage, user, model_id, data.values)
    return _warnings(result, locale, list(data.values))


@router.post(
    "/models/{model_id}/predict/batch",
    response_model=BatchPredictionResult,
    responses={
        **_ERRORS,
        409: {"model": ErrorResponse},
        413: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
    },
    dependencies=[Depends(verify_csrf), Depends(PREDICTION_LIMIT)],
)
async def predict_batch(
    model_id: uuid.UUID,
    file: Annotated[UploadFile, File(description="CSV with the model's columns")],
    user: CurrentUser,
    db: DbSession,
    storage: StorageDep,
    settings: SettingsDep,
    locale: RequestLocale,
) -> BatchPredictionResult:
    """Previsões para cada linha de um CSV (UTF-8, com cabeçalho)."""
    limit = settings.predict_max_bytes
    # Lê só até o limite + 1 byte: basta para saber se passou, sem carregar o resto.
    content = await file.read(limit + 1)
    if len(content) > limit:
        raise predictions.PredictionFileTooLargeError(
            f"The file is larger than {limit // (1024 * 1024)} MB."
        )
    result = await predictions.predict_batch(
        db, storage, user, model_id, content, settings.predict_max_rows
    )
    model = await service.get_model(db, user, model_id)
    return _warnings(result, locale, [str(column["name"]) for column in model.input_schema])
