"""Regras do registro de modelos: listar, consultar e excluir (ADR-0018).

Toda consulta parte de ``_visible_models``: modelos de projetos e datasets
ativos do próprio usuário. O modelo de outra pessoa simplesmente "não existe"
(404).
"""

from __future__ import annotations

import uuid

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.database.base import utcnow
from app.infrastructure.storage import LocalStorage
from app.models import Dataset, MlModel, Project, User


class ModelNotFoundError(NotFoundError):
    code = "model_not_found"
    message = "Model not found."


def _visible_models(user: User) -> Select[MlModel]:
    return (
        select(MlModel)
        .join(Project, MlModel.project_id == Project.id)
        .join(Dataset, MlModel.dataset_id == Dataset.id)
        .where(
            Project.user_id == user.id,
            Project.deleted_at.is_(None),
            Dataset.deleted_at.is_(None),
            MlModel.deleted_at.is_(None),
        )
    )


async def list_models(
    db: AsyncSession,
    user: User,
    project_id: uuid.UUID | None,
    limit: int,
    offset: int,
) -> list[MlModel]:
    """Modelos do usuário, dos mais novos aos mais antigos."""
    query = _visible_models(user)
    if project_id is not None:
        query = query.where(MlModel.project_id == project_id)
    query = query.order_by(MlModel.created_at.desc(), MlModel.id.desc()).limit(limit).offset(offset)
    return list(await db.scalars(query))


async def get_model(db: AsyncSession, user: User, model_id: uuid.UUID) -> MlModel:
    model = await db.scalar(_visible_models(user).where(MlModel.id == model_id))
    if model is None:
        raise ModelNotFoundError()
    return model


async def delete_model(
    db: AsyncSession, storage: LocalStorage, user: User, model_id: uuid.UUID
) -> None:
    """Exclusão lógica da linha (a versão não é reutilizada) e o arquivo apagado."""
    model = await get_model(db, user, model_id)
    model.deleted_at = utcnow()
    await storage.forget(db, [model.artifact_path])
    await db.commit()
    storage.delete(model.artifact_path)
