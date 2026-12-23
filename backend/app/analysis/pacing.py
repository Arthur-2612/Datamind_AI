"""Ritmo das chamadas ao modelo de linguagem.

Provedores limitam quantos pedidos cabem num minuto: o plano gratuito do
Gemini, por exemplo, aceita 5. Uma análise faz vários pedidos (o plano, uma
explicação por passo e o resumo), então sem controle ela estoura o limite em
segundos e o provedor responde 429 ("RESOURCE_EXHAUSTED").

Aqui ficam duas defesas simples:

- ``RequestPacer`` espera a vez antes de cada pedido, para nunca passar de N
  pedidos em 60 segundos (janela deslizante);
- ``retry_delay`` reconhece a recusa por limite e diz quanto esperar antes de
  tentar de novo, usando o tempo que o próprio provedor sugere.
"""

from __future__ import annotations

import asyncio
import re
import time
from collections import deque
from collections.abc import Callable

WINDOW_SECONDS = 60.0
# Sem sugestão do provedor, esperamos isto; com sugestão, nunca mais que o teto.
DEFAULT_RETRY_SECONDS = 20.0
MAX_RETRY_SECONDS = 60.0

_RETRY_IN = re.compile(r"retry in (\d+(?:\.\d+)?)\s*s", re.IGNORECASE)
_RETRY_DELAY = re.compile(r"retryDelay'?\"?\s*:\s*'?\"?(\d+(?:\.\d+)?)s", re.IGNORECASE)


class RequestPacer:
    """Deixa passar no máximo ``per_minute`` pedidos a cada 60 segundos.

    Guarda o horário dos últimos pedidos. Se a janela estiver cheia, espera
    até o mais antigo sair dela. O ``Lock`` garante que duas análises ao mesmo
    tempo não usem a mesma vaga.
    """

    def __init__(
        self,
        per_minute: int,
        clock: Callable[[], float] = time.monotonic,
        sleep: Callable[[float], object] = asyncio.sleep,
    ) -> None:
        self.per_minute = per_minute
        self._clock = clock
        self._sleep = sleep
        self._sent: deque[float] = deque()
        self._lock = asyncio.Lock()

    async def wait(self) -> None:
        async with self._lock:
            while True:
                now = self._clock()
                while self._sent and now - self._sent[0] >= WINDOW_SECONDS:
                    self._sent.popleft()
                if len(self._sent) < self.per_minute:
                    self._sent.append(now)
                    return
                await self._sleep(WINDOW_SECONDS - (now - self._sent[0]))  # type: ignore[misc]


def retry_delay(error: BaseException) -> float | None:
    """Segundos a esperar se ``error`` for uma recusa por limite (HTTP 429).

    Devolve ``None`` para qualquer outro erro, que não deve ser repetido. Olha
    também as causas encadeadas, porque o ADK embrulha o erro do provedor.
    """
    current: BaseException | None = error
    while current is not None:
        code = getattr(current, "code", None) or getattr(current, "status_code", None)
        if code == 429:
            text = str(current)
            match = _RETRY_IN.search(text) or _RETRY_DELAY.search(text)
            seconds = float(match.group(1)) if match else DEFAULT_RETRY_SECONDS
            return min(seconds, MAX_RETRY_SECONDS)
        current = current.__cause__ or current.__context__
    return None
