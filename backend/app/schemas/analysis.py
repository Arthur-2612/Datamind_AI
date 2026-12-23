"""Formato dos dados de análises que entram e saem da API."""

from __future__ import annotations

import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.analysis.plan import AnalysisType
from app.analysis.report import Report
from app.analysis.results import ToolResult


class AnalysisStatus(StrEnum):
    QUEUED = "queued"  # criada, esperando começar
    PLANNING = "planning"  # montando o plano
    RUNNING = "running"  # executando as tarefas
    COMPLETED = "completed"  # terminou (algumas tarefas podem ter falhado)
    FAILED = "failed"  # nenhuma tarefa terminou, ou o plano não pôde ser feito
    CANCELLED = "cancelled"


class TaskStatus(StrEnum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    SKIPPED = "skipped"  # uma tarefa da qual ela dependia não terminou
    CANCELLED = "cancelled"


ACTIVE_STATUSES = (AnalysisStatus.QUEUED, AnalysisStatus.PLANNING, AnalysisStatus.RUNNING)


class AnalysisCreate(BaseModel):
    analysis_type: AnalysisType
    # Pergunta livre: só é aceita quando há um LLM configurado.
    question: str | None = Field(default=None, max_length=1000)
    # Coluna a prever. Usada pelo tipo machine_learning; sem ela, o plano agrupa linhas.
    target_column: str | None = Field(default=None, max_length=255)
    # Versão do dataset a analisar; sem ela, a versão atual (ADR-0020).
    dataset_version_id: uuid.UUID | None = None

    @field_validator("question", "target_column")
    @classmethod
    def _blank_is_none(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


class AnalysisRead(BaseModel):
    """Resumo de uma análise (usado nas listas)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    dataset_id: uuid.UUID
    dataset_name: str
    # A versão analisada (ADR-0020); o número é o que a tela mostra.
    dataset_version_id: uuid.UUID
    dataset_version_number: int
    project_id: uuid.UUID
    project_name: str
    analysis_type: AnalysisType
    question: str | None
    target_column: str | None
    status: AnalysisStatus
    planner: str | None
    plan_note: str | None
    llm_model: str | None
    # Idioma do texto escrito pelo LLM nesta análise (ADR-0022).
    language: Literal["en", "pt"]
    error_message: str | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None


class LlmUsageRead(BaseModel):
    """Uso do LLM somado (análise inteira ou um passo).

    Tokens e custo ficam vazios quando algum provedor não informou os tokens
    ou quando falta o preço de algum modelo: nunca uma soma parcial.
    """

    calls: int
    input_tokens: int | None
    output_tokens: int | None
    estimated_cost_usd: float | None


class TaskRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    key: str
    position: int
    title: str
    agent: str
    tool: str
    params: dict[str, Any]
    depends_on: list[str]
    status: TaskStatus
    result: ToolResult | None
    interpretation: str | None
    error_message: str | None
    started_at: datetime | None
    finished_at: datetime | None
    llm_usage: LlmUsageRead | None = None


class AnalysisDetail(AnalysisRead):
    report: Report | None
    tasks: list[TaskRead]
    llm_usage: LlmUsageRead | None = None
    llm_budget_tokens: int | None = None  # orçamento de tokens configurado
