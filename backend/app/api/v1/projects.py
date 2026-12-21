"""Rotas (endereços) da API de projetos.

As rotas são finas de propósito: recebem o pedido, chamam o serviço e
devolvem a resposta. As regras ficam em app/services/projects.py.

- Depends(verify_csrf): protege pedidos que alteram dados (veja o guia).
- CurrentUser: só deixa passar quem está logado e nos diz quem é.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, status

from app.api.deps import CurrentUser, DbSession, verify_csrf
from app.core.errors import ErrorResponse
from app.schemas.project import ProjectCreate, ProjectRead, ProjectUpdate
from app.services import projects as service

router = APIRouter(prefix="/projects", tags=["projects"])

# Respostas de erro documentadas no /docs para todas as rotas deste arquivo.
_ERRORS: dict[int | str, dict[str, object]] = {
    401: {"model": ErrorResponse},
    404: {"model": ErrorResponse},
}


@router.get("", response_model=list[ProjectRead], responses=_ERRORS)
async def list_projects(user: CurrentUser, db: DbSession) -> list[ProjectRead]:
    projects = await service.list_projects(db, user)
    return [ProjectRead.model_validate(p) for p in projects]


@router.post(
    "",
    response_model=ProjectRead,
    status_code=status.HTTP_201_CREATED,
    responses={**_ERRORS, 409: {"model": ErrorResponse}},
    dependencies=[Depends(verify_csrf)],
)
async def create_project(payload: ProjectCreate, user: CurrentUser, db: DbSession) -> ProjectRead:
    project = await service.create_project(db, user, payload)
    return ProjectRead.model_validate(project)


@router.get("/{project_id}", response_model=ProjectRead, responses=_ERRORS)
async def get_project(project_id: uuid.UUID, user: CurrentUser, db: DbSession) -> ProjectRead:
    project = await service.get_project(db, user, project_id)
    return ProjectRead.model_validate(project)


@router.patch(
    "/{project_id}",
    response_model=ProjectRead,
    responses={**_ERRORS, 409: {"model": ErrorResponse}},
    dependencies=[Depends(verify_csrf)],
)
async def update_project(
    project_id: uuid.UUID, payload: ProjectUpdate, user: CurrentUser, db: DbSession
) -> ProjectRead:
    project = await service.update_project(db, user, project_id, payload)
    return ProjectRead.model_validate(project)


@router.delete(
    "/{project_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=_ERRORS,
    dependencies=[Depends(verify_csrf)],
)
async def delete_project(project_id: uuid.UUID, user: CurrentUser, db: DbSession) -> None:
    await service.delete_project(db, user, project_id)
