"""Conversas: listar, criar e enviar mensagens que iniciam análises."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import NotFoundError
from app.database.base import utcnow
from app.i18n import Locale
from app.models import Analysis, Conversation, Message, Project, User
from app.schemas.analysis import AnalysisCreate
from app.schemas.conversation import MessageCreate
from app.services import analyses, datasets, projects

NEW_TITLE = "New conversation"
TITLE_LENGTH = 80
LIST_LIMIT = 100


async def list_conversations(
    db: AsyncSession, user: User, project_id: uuid.UUID
) -> list[Conversation]:
    await projects.get_project(db, user, project_id)  # 404 se o projeto não for do usuário
    return list(
        await db.scalars(
            select(Conversation)
            .where(Conversation.project_id == project_id, Conversation.user_id == user.id)
            .order_by(Conversation.updated_at.desc())
            .limit(LIST_LIMIT)
        )
    )


async def create_conversation(db: AsyncSession, user: User, project_id: uuid.UUID) -> Conversation:
    await projects.get_project(db, user, project_id)
    conversation = Conversation(project_id=project_id, user_id=user.id, title=NEW_TITLE)
    db.add(conversation)
    await db.commit()
    return await get_conversation(db, user, conversation.id)


async def get_conversation(
    db: AsyncSession, user: User, conversation_id: uuid.UUID
) -> Conversation:
    conversation = await db.scalar(
        select(Conversation)
        .join(Project, Conversation.project_id == Project.id)
        .where(
            Conversation.id == conversation_id,
            Conversation.user_id == user.id,
            Project.deleted_at.is_(None),
        )
    )
    if conversation is None:
        raise NotFoundError("Conversation not found.", code="conversation_not_found")
    return conversation


async def send_message(
    db: AsyncSession,
    user: User,
    conversation_id: uuid.UUID,
    data: MessageCreate,
    llm_available: bool,
    language: Locale = "en",
) -> tuple[Message, Analysis]:
    """Grava a mensagem e a análise que ela inicia, na mesma transação."""
    conversation = await get_conversation(db, user, conversation_id)
    dataset = await datasets.get_dataset(db, user, data.dataset_id)
    if dataset.project_id != conversation.project_id:
        # Dataset de outro projeto (mesmo que do usuário): tratado como inexistente.
        raise NotFoundError("Dataset not found.", code="dataset_not_found")

    # Sem LLM, ninguém leria a pergunta: a análise segue o plano fixo do tipo.
    request = AnalysisCreate(
        analysis_type=data.analysis_type,
        question=data.content if llm_available else None,
        target_column=data.target_column,
    )
    analysis = await analyses.prepare_analysis(
        db, user, dataset.id, request, llm_available, language
    )
    message = Message(
        conversation_id=conversation.id,
        content=data.content,
        dataset_id=dataset.id,
        analysis_id=analysis.id,
    )
    db.add(message)
    if conversation.title == NEW_TITLE and not conversation.messages:
        conversation.title = _title(data.content)
    conversation.updated_at = utcnow()
    await db.commit()
    return message, analysis


def _title(content: str) -> str:
    """O começo da primeira mensagem, cortado numa palavra inteira."""
    text = " ".join(content.split())
    if len(text) <= TITLE_LENGTH:
        return text
    return text[:TITLE_LENGTH].rsplit(" ", 1)[0] + "…"
