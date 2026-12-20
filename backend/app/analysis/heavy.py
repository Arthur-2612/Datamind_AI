"""Execução isolada das ferramentas pesadas (ADR-0016, item 1).

Treinar um modelo ou rodar um Isolation Forest pode demorar e usar muita
memória. Se isso rodasse numa thread da API, uma tarefa travada prenderia o
servidor: em Python não dá para matar uma thread. Por isso a ferramenta
pesada roda num **processo filho**:

- o filho lê o Parquet sozinho (recebe o caminho, não a tabela inteira);
- **depois** de ler, o filho ganha um limite de memória (``setrlimit``) e
  passa a calcular com uma thread só; passou do limite, a alocação falha
  com ``MemoryError``.

  Por que ler antes de limitar? O limite conta memória *virtual*, e cada
  thread nova reserva bastante dela (pilha e área própria do ``malloc``).
  O leitor de Parquet abre várias threads e falharia com o limite já
  ativo. O tamanho do arquivo já é limitado no upload; o que o limite
  protege é o cálculo (treino de modelos), que é onde a memória pode
  explodir;
- o pai espera até um tempo limite; passou disso, mata o filho (``kill``);
- só um processo pesado roda por vez na API inteira (um semáforo).

O pai chama ``run_heavy`` dentro de uma thread (``asyncio.to_thread``) para
que a espera não trave o loop de eventos da API.
"""

from __future__ import annotations

import multiprocessing
import os
import threading
from collections.abc import Callable
from dataclasses import dataclass
from multiprocessing.connection import Connection
from pathlib import Path
from typing import Any

import pandas as pd
from threadpoolctl import threadpool_limits

from app.analysis.results import ToolResult
from app.analysis.tools.base import Params, ToolError, sample_rows

try:  # ``resource`` só existe em Linux e macOS
    import resource
except ImportError:  # pragma: no cover - Windows sem Docker
    resource = None  # type: ignore[assignment]

OUT_OF_MEMORY = "The task needed more memory than the limit of {mb} MB and was stopped."
TIMED_OUT = "The task took longer than {seconds} seconds and was stopped."
CRASHED = "The task stopped unexpectedly."
UNEXPECTED = "The task failed because of an unexpected error."

# "spawn" cria um Python novo, sem copiar o estado da API (conexões, threads).
_CONTEXT = multiprocessing.get_context("spawn")
# Um processo pesado por vez: duas tarefas pesadas juntas dobrariam a memória.
_ONE_AT_A_TIME = threading.Semaphore(1)


@dataclass(frozen=True)
class HeavyLimits:
    memory_mb: int
    timeout_seconds: float
    max_rows: int


def _current_virtual_memory() -> int | None:
    """Memória virtual já usada pelo processo (em bytes), lida do Linux."""
    try:
        pages = int(Path("/proc/self/statm").read_text().split()[0])
    except (OSError, ValueError, IndexError):
        return None  # macOS não tem /proc
    return pages * os.sysconf("SC_PAGE_SIZE")


def _limit_memory(memory_mb: int) -> None:
    """Limita a memória do filho: o que já está carregado + ``memory_mb``.

    Só as bibliotecas (pandas, numpy, scikit-learn) já ocupam centenas de MB de
    memória virtual; por isso o limite é somado ao que o processo já usa.
    """
    if resource is None:
        return
    used = _current_virtual_memory()
    if used is None:
        return
    limit = used + memory_mb * 1024 * 1024
    resource.setrlimit(resource.RLIMIT_AS, (limit, limit))


def _child(
    conn: Connection,
    run: Callable[[pd.DataFrame, Any], ToolResult],
    params_type: type[Params],
    params: dict[str, Any],
    parquet_path: str,
    limits: HeavyLimits,
) -> None:
    """Roda dentro do processo filho e devolve o resultado pelo "cano" (pipe)."""
    try:
        frame, note = sample_rows(pd.read_parquet(parquet_path), limits.max_rows)
        _limit_memory(limits.memory_mb)
        # Uma thread só nas bibliotecas numéricas (BLAS, OpenMP): nenhuma
        # thread nova precisa ser criada depois do limite.
        with threadpool_limits(limits=1):
            result = run(frame, params_type.model_validate(params))
        if note:
            result.notes.append(note)
        conn.send(("ok", result.model_dump(mode="json")))
    except ToolError as exc:
        conn.send(("tool_error", str(exc)))
    except MemoryError:
        conn.send(("tool_error", OUT_OF_MEMORY.format(mb=limits.memory_mb)))
    except Exception as exc:  # o pai registra no log; o usuário vê a mensagem genérica
        conn.send(("error", f"{type(exc).__name__}: {exc}"[:1000]))
    finally:
        conn.close()


def run_heavy(
    run: Callable[[pd.DataFrame, Any], ToolResult],
    params: Params,
    parquet_path: Path,
    limits: HeavyLimits,
) -> ToolResult:
    """Executa a ferramenta num processo filho. Erros viram ``ToolError``."""
    with _ONE_AT_A_TIME:
        receiver, sender = _CONTEXT.Pipe(duplex=False)
        process = _CONTEXT.Process(
            target=_child,
            args=(
                sender,
                run,
                type(params),
                params.model_dump(mode="json"),
                str(parquet_path),
                limits,
            ),
            daemon=True,  # se a API cair, o filho cai junto
        )
        process.start()
        sender.close()  # o pai só lê; fechar aqui permite notar se o filho morreu
        try:
            if not receiver.poll(limits.timeout_seconds):
                raise ToolError(TIMED_OUT.format(seconds=round(limits.timeout_seconds)))
            kind, payload = receiver.recv()
        except EOFError:
            # O filho morreu sem responder (ex.: o sistema o encerrou por memória).
            raise ToolError(CRASHED) from None
        finally:
            if process.is_alive():
                process.kill()
            process.join()
            receiver.close()

    if kind == "ok":
        return ToolResult.model_validate(payload)
    if kind == "tool_error":
        raise ToolError(payload)
    raise RuntimeError(payload)  # erro inesperado: o motor registra e mostra UNEXPECTED
