"""Rotas das conversas do workspace (ADR-0017).

Enviar uma mensagem responde 201 e inicia uma análise em segundo plano,
como o botão "Run analysis" da página do dataset.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Request, status

from app.analysis import engine
from app.api.deps import ANALYSIS_LIMIT, CurrentUser, DbSession, RequestLocale, verify_csrf
from app.api.v1.datasets import StorageDep
from app.core.errors import ErrorResponse
from app.i18n import Locale, localize
from app.schemas.conversation import (
    ConversationDetail,
    ConversationRead,
    MessageCreate,
    MessageRead,
)
from app.services import conversations as service

router = APIRouter(tags=["conversations"])


def _titled[C: ConversationRead](conversation: C, locale: Locale) -> C:
    """O título padrão ("New conversation") no idioma pedido; títulos da pessoa ficam."""
    if conversation.title == service.NEW_TITLE:
        conversation.title = localize(conversation.title, locale)
    return conversation


_ERRORS: dict[int | str, dict[str, object]] = {
    401: {"model": ErrorResponse},
    404: {"model": ErrorResponse},
}


@router.get(
    "/projects/{project_id}/conversations",
    response_model=list[ConversationRead],
    responses=_ERRORS,
)
async def list_conversations(
    project_id: uuid.UUID, user: CurrentUser, db: DbSession, locale: RequestLocale
) -> list[ConversationRead]:
    items = await service.list_conversations(db, user, project_id)
    return [_titled(ConversationRead.model_validate(c), locale) for c in items]


@router.post(
    "/projects/{project_id}/conversations",
    response_model=ConversationDetail,
    status_code=status.HTTP_201_CREATED,
    responses=_ERRORS,
    dependencies=[Depends(verify_csrf)],
)
async def create_conversation(
    project_id: uuid.UUID, user: CurrentUser, db: DbSession, locale: RequestLocale
) -> ConversationDetail:
    conversation = await service.create_conversation(db, user, project_id)
    return _titled(ConversationDetail.model_validate(conversation), locale)


@router.get(
    "/conversations/{conversation_id}", response_model=ConversationDetail, responses=_ERRORS
)
async def get_conversation(
    conversation_id: uuid.UUID, user: CurrentUser, db: DbSession, locale: RequestLocale
) -> ConversationDetail:
    conversation = await service.get_conversation(db, user, conversation_id)
    return _titled(ConversationDetail.model_validate(conversation), locale)


@router.post(
    "/conversations/{conversation_id}/messages",
    response_model=MessageRead,
    status_code=status.HTTP_201_CREATED,
    responses={**_ERRORS, 409: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
    dependencies=[Depends(verify_csrf), Depends(ANALYSIS_LIMIT)],
)
async def send_message(
    conversation_id: uuid.UUID,
    data: MessageCreate,
    request: Request,
    background: BackgroundTasks,
    user: CurrentUser,
    db: DbSession,
    storage: StorageDep,
    locale: RequestLocale,
) -> MessageRead:
    llm = request.app.state.analysis_llm
    message, analysis = await service.send_message(
        db, user, conversation_id, data, llm is not None, locale
    )
    background.add_task(
        engine.run_analysis, request.app.state.session_factory, storage, llm, analysis.id
    )
    return MessageRead.model_validate(message)
