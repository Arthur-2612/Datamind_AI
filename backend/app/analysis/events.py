"""Eventos da análise (ADR-0017).

Cada mudança importante vira uma linha em ``analysis_events``, gravada na
mesma transação que muda o estado: quem lê os eventos nunca vê algo que o
banco não confirmou. ``sequence`` conta 1, 2, 3... por análise, e o stream
SSE usa esse número para continuar de onde parou numa reconexão.
"""

from __future__ import annotations

import uuid
from enum import StrEnum
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AnalysisEvent


class EventType(StrEnum):
    PLANNING = "analysis.planning"
    PLANNED = "analysis.planned"
    TASK_STARTED = "task.started"
    TASK_COMPLETED = "task.completed"
    TASK_FAILED = "task.failed"
    TASK_SKIPPED = "task.skipped"
    COMPLETED = "analysis.completed"
    FAILED = "analysis.failed"
    CANCELLED = "analysis.cancelled"


# Eventos depois dos quais nada mais acontece na análise.
FINAL_EVENTS = {EventType.COMPLETED, EventType.FAILED, EventType.CANCELLED}


async def emit(
    db: AsyncSession,
    analysis_id: uuid.UUID,
    event_type: EventType,
    task_key: str | None = None,
    payload: dict[str, Any] | None = None,
) -> None:
    """Acrescenta um evento à transação atual; quem chama faz o commit.

    O próximo número vem do maior já gravado. Só o motor escreve eventos de
    uma análise, um de cada vez, então não há corrida entre dois escritores.
    """
    last = await db.scalar(
        select(func.max(AnalysisEvent.sequence)).where(AnalysisEvent.analysis_id == analysis_id)
    )
    db.add(
        AnalysisEvent(
            analysis_id=analysis_id,
            sequence=(last or 0) + 1,
            event_type=event_type.value,
            task_key=task_key,
            payload=payload or {},
        )
    )
    # Grava já (sem commit), para o próximo "max" enxergar este evento.
    await db.flush()
