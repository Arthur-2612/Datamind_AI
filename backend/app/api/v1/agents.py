"""Rota do monitoramento dos agentes (ADR-0017, item 8)."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.deps import CurrentUser, DbSession, RequestLocale
from app.core.errors import ErrorResponse
from app.schemas.agent import AgentStats
from app.services import agents as service

router = APIRouter(tags=["agents"])


@router.get(
    "/agents",
    response_model=list[AgentStats],
    responses={401: {"model": ErrorResponse}},
)
async def list_agent_stats(
    user: CurrentUser, db: DbSession, locale: RequestLocale
) -> list[AgentStats]:
    return await service.agent_stats(db, user, locale)
