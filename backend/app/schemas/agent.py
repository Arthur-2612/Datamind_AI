"""Formatos de saída do monitoramento dos agentes (ADR-0017, item 8)."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel

from app.analysis.tools import Agent


class AgentTool(BaseModel):
    name: str
    title: str
    description: str
    heavy: bool


class AgentStats(BaseModel):
    """Números das tarefas da pessoa para um agente. Nada estimado: só contagens
    e durações calculadas das datas gravadas em cada tarefa."""

    agent: Agent
    tools: list[AgentTool]
    tasks_completed: int
    tasks_failed: int
    tasks_skipped: int
    # Concluídas / (concluídas + falhas), de 0 a 1. None sem nenhuma tarefa executada.
    success_rate: float | None
    mean_duration_ms: float | None
    median_duration_ms: float | None
    last_run_at: datetime | None
