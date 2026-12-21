"""Stream SSE dos eventos de uma análise (ADR-0017).

SSE (Server-Sent Events) é uma resposta HTTP que não termina: o servidor
vai escrevendo mensagens de texto, e o navegador (``EventSource``) recebe
cada uma assim que chega. Cada mensagem tem a forma::

    id: 7
    event: task.completed
    data: {"sequence": 7, ...}

O ``id`` é o número do evento. Se a conexão cair, o navegador reconecta
sozinho mandando ``Last-Event-ID: 7``, e o stream continua do evento 8.

Os eventos novos são buscados no banco a cada ``poll_seconds``. Cada busca
abre e fecha a sua sessão, então um stream aberto não prende uma conexão do
banco enquanto espera.
"""

from __future__ import annotations

import asyncio
import json
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import Analysis, AnalysisEvent
from app.schemas.analysis import ACTIVE_STATUSES

BATCH = 200  # eventos por busca; uma análise tem poucas dezenas
RETRY_MS = 3_000  # quanto o navegador espera antes de reconectar


@dataclass(frozen=True)
class StreamLimits:
    poll_seconds: float
    heartbeat_seconds: float
    max_seconds: float


def parse_last_event_id(header: str | None) -> int:
    """O número do último evento recebido; qualquer valor estranho vira 0."""
    try:
        return max(0, int(header or 0))
    except ValueError:
        return 0


def format_event(event: AnalysisEvent) -> str:
    data = {
        "sequence": event.sequence,
        "event_type": event.event_type,
        "task_key": event.task_key,
        "payload": event.payload,
        "created_at": event.created_at.isoformat(),
    }
    # json.dumps nunca gera quebra de linha, que encerraria a mensagem SSE.
    return f"id: {event.sequence}\nevent: {event.event_type}\ndata: {json.dumps(data)}\n\n"


async def _read(
    factory: async_sessionmaker[AsyncSession], analysis_id: uuid.UUID, after: int
) -> tuple[list[AnalysisEvent], bool]:
    """Eventos depois de ``after`` e se a análise ainda está ativa."""
    async with factory() as db:
        # O status vem ANTES dos eventos. O motor grava o evento final junto
        # com o status final; então, se o status já é final aqui, a busca
        # seguinte enxerga todos os eventos. Na ordem inversa, o evento final
        # poderia chegar entre as duas leituras e o stream fecharia sem ele.
        status = await db.scalar(select(Analysis.status).where(Analysis.id == analysis_id))
        events = list(
            await db.scalars(
                select(AnalysisEvent)
                .where(AnalysisEvent.analysis_id == analysis_id, AnalysisEvent.sequence > after)
                .order_by(AnalysisEvent.sequence)
                .limit(BATCH)
            )
        )
    return events, status in ACTIVE_STATUSES


async def event_stream(
    factory: async_sessionmaker[AsyncSession],
    analysis_id: uuid.UUID,
    after: int,
    limits: StreamLimits,
    disconnected: Callable[[], Awaitable[bool]],
) -> AsyncIterator[str]:
    yield f"retry: {RETRY_MS}\n\n"
    started = last_write = time.monotonic()
    while True:
        events, active = await _read(factory, analysis_id, after)
        for event in events:
            yield format_event(event)
            after = event.sequence
        now = time.monotonic()
        if events:
            last_write = now
        elif not active:
            # Terminou e não há mais nada a enviar: fecha o stream.
            return
        if len(events) == BATCH:
            continue  # ainda há eventos acumulados: envia sem esperar
        if now - started >= limits.max_seconds or await disconnected():
            return
        if now - last_write >= limits.heartbeat_seconds:
            yield ": heartbeat\n\n"  # linha com ":" é comentário, ignorada pelo navegador
            last_write = now
        await asyncio.sleep(limits.poll_seconds)
