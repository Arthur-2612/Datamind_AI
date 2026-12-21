"""Rotas do registro de modelos (ADR-0018)."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import CurrentUser, DbSession, verify_csrf
from app.api.v1.analyses import MAX_PAGE
from app.api.v1.datasets import StorageDep
from app.core.errors import ErrorResponse
from app.schemas.ml_model import ModelRead
from app.services import ml_models as service

router = APIRouter(tags=["models"])

_ERRORS: dict[int | str, dict[str, object]] = {
    401: {"model": ErrorResponse},
    404: {"model": ErrorResponse},
}


@router.get("/models", response_model=list[ModelRead], responses=_ERRORS)
async def list_models(
    user: CurrentUser,
    db: DbSession,
    project_id: uuid.UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[ModelRead]:
    items = await service.list_models(db, user, project_id, limit, offset)
    return [ModelRead.model_validate(m) for m in items]


@router.get("/models/{model_id}", response_model=ModelRead, responses=_ERRORS)
async def get_model(model_id: uuid.UUID, user: CurrentUser, db: DbSession) -> ModelRead:
    return ModelRead.model_validate(await service.get_model(db, user, model_id))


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
