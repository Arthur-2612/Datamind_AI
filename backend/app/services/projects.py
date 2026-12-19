"""Regras de negócio dos projetos.

Regra de ouro: TODA consulta filtra pelo dono (user_id) e ignora projetos
excluídos. Assim um usuário nunca vê nem altera projetos de outra pessoa.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.models import Project, User
from app.schemas.project import ProjectCreate, ProjectUpdate

NAME_TAKEN = "Você já tem um projeto com esse nome."


async def list_projects(db: AsyncSession, user: User) -> list[Project]:
    """Projetos ativos do usuário, do mais recente para o mais antigo."""
    query = (
        select(Project)
        .where(Project.user_id == user.id, Project.deleted_at.is_(None))
        .order_by(Project.created_at.desc())
    )
    result = await db.scalars(query)
    return list(result)


async def get_project(db: AsyncSession, user: User, project_id: uuid.UUID) -> Project:
    """Busca um projeto do usuário.

    Se o projeto não existir, for de outra pessoa ou estiver excluído, a
    resposta é a mesma (404). Assim não revelamos que projetos alheios existem.
    """
    query = select(Project).where(
        Project.id == project_id,
        Project.user_id == user.id,
        Project.deleted_at.is_(None),
    )
    project = await db.scalar(query)
    if project is None:
        raise NotFoundError("Projeto não encontrado.", code="project_not_found")
    return project


async def create_project(db: AsyncSession, user: User, data: ProjectCreate) -> Project:
    project = Project(user_id=user.id, name=data.name, description=data.description)
    db.add(project)
    await _save(db)
    await db.refresh(project)  # recarrega created_at/updated_at preenchidos pelo banco
    return project


async def update_project(
    db: AsyncSession, user: User, project_id: uuid.UUID, data: ProjectUpdate
) -> Project:
    project = await get_project(db, user, project_id)
    if data.name is not None:
        project.name = data.name
    # "description" pode vir como null de propósito, para apagar a descrição.
    # model_fields_set diz quais campos o usuário realmente enviou.
    if "description" in data.model_fields_set:
        project.description = data.description
    await _save(db)
    await db.refresh(project)
    return project


async def delete_project(db: AsyncSession, user: User, project_id: uuid.UUID) -> None:
    project = await get_project(db, user, project_id)
    project.deleted_at = datetime.now(UTC)  # exclusão lógica
    await db.commit()


async def _save(db: AsyncSession) -> None:
    """Grava no banco, transformando "nome repetido" num erro amigável (409)."""
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise ConflictError(NAME_TAKEN, code="project_name_taken") from exc
