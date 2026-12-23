"""Tabelas de análises (ADR-0015).

- ``analyses``: um pedido de análise sobre uma versão de um dataset, com o
  plano gerado e o status geral.
- ``analysis_tasks``: uma linha por tarefa do plano, com o resultado calculado
  pela ferramenta e, quando há LLM, a interpretação em texto.
- ``analysis_events``: o que aconteceu, em ordem (ADR-0017). A tela ao vivo e
  a linha do tempo são montadas a partir desses eventos.
- ``llm_calls``: uma linha por chamada ao LLM, com os tokens que o provedor
  informou (ADR-0019). O custo é calculado na leitura, nunca gravado.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    ForeignKey,
    Index,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, CreatedAtMixin, TimestampMixin, UUIDPrimaryKeyMixin
from app.models.dataset import Dataset, DatasetVersion

ANALYSIS_STATUSES = ("queued", "planning", "running", "completed", "failed", "cancelled")
# Mesmos valores de AnalysisType (analysis/plan.py); uma migration muda esta lista.
ANALYSIS_TYPES = (
    "data_quality",
    "exploratory",
    "statistical",
    "anomaly_detection",
    "machine_learning",
)
LLM_PURPOSES = ("plan", "interpret", "summarize")
LANGUAGES = ("en", "pt")
TASK_STATUSES = ("pending", "running", "completed", "failed", "skipped", "cancelled")


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


class Analysis(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "analyses"

    dataset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False
    )
    # Guardamos a versão usada: se o dataset ganhar versões novas, a análise
    # continua apontando para os dados exatos que ela leu.
    dataset_version_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("dataset_versions.id", ondelete="CASCADE"), nullable=False
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )

    analysis_type: Mapped[str] = mapped_column(String(32), nullable=False)
    question: Mapped[str | None] = mapped_column(String(1000))
    # Coluna a prever (análises de machine learning).
    target_column: Mapped[str | None] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(16), nullable=False)

    # "template" (plano fixo) ou "ai" (plano feito pelo LLM e validado).
    planner: Mapped[str | None] = mapped_column(String(16))
    plan: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    plan_note: Mapped[str | None] = mapped_column(String(500))
    # Relatório final (destaques e resumo); ver app/analysis/report.py.
    report: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    # Modelo de LLM usado (para auditoria); vazio quando não houve LLM.
    llm_model: Mapped[str | None] = mapped_column(String(100))
    # Idioma de quem pediu: o texto do LLM é escrito nele (ADR-0022).
    language: Mapped[str] = mapped_column(String(2), nullable=False, server_default="en")

    error_message: Mapped[str | None] = mapped_column(String(500))
    cancel_requested_at: Mapped[datetime | None] = mapped_column()
    started_at: Mapped[datetime | None] = mapped_column()
    finished_at: Mapped[datetime | None] = mapped_column()

    dataset: Mapped[Dataset] = relationship(lazy="joined")
    dataset_version: Mapped[DatasetVersion] = relationship(lazy="joined")
    tasks: Mapped[list[AnalysisTask]] = relationship(
        lazy="selectin", order_by="AnalysisTask.position", cascade="all, delete-orphan"
    )

    __table_args__ = (
        CheckConstraint(_in("status", ANALYSIS_STATUSES), name="status_valid"),
        CheckConstraint(_in("analysis_type", ANALYSIS_TYPES), name="type_valid"),
        CheckConstraint(_in("language", LANGUAGES), name="language_valid"),
        Index("ix_analyses_dataset_id_created_at", "dataset_id", "created_at"),
    )

    # Atalhos para a API mostrar de onde a análise veio.
    @property
    def dataset_version_number(self) -> int:
        return self.dataset_version.version_number

    @property
    def dataset_name(self) -> str:
        return self.dataset.original_filename

    @property
    def project_id(self) -> uuid.UUID:
        return self.dataset.project_id

    @property
    def project_name(self) -> str:
        return self.dataset.project.name


class AnalysisTask(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "analysis_tasks"

    analysis_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("analyses.id", ondelete="CASCADE"), nullable=False
    )
    key: Mapped[str] = mapped_column(String(32), nullable=False)  # id da tarefa no plano
    position: Mapped[int] = mapped_column(nullable=False)  # ordem de execução
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    agent: Mapped[str] = mapped_column(String(32), nullable=False)
    tool: Mapped[str] = mapped_column(String(64), nullable=False)
    params: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    depends_on: Mapped[list[str]] = mapped_column(JSONB, nullable=False)

    status: Mapped[str] = mapped_column(String(16), nullable=False)
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    interpretation: Mapped[str | None] = mapped_column(Text)
    error_message: Mapped[str | None] = mapped_column(String(500))
    started_at: Mapped[datetime | None] = mapped_column()
    finished_at: Mapped[datetime | None] = mapped_column()

    __table_args__ = (
        CheckConstraint(_in("status", TASK_STATUSES), name="status_valid"),
        UniqueConstraint("analysis_id", "key"),
    )


class AnalysisEvent(CreatedAtMixin, Base):
    """Um acontecimento da análise. ``sequence`` conta 1, 2, 3... por análise."""

    __tablename__ = "analysis_events"

    # Número inteiro crescente: eventos são muitos e só existem dentro da análise.
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    analysis_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("analyses.id", ondelete="CASCADE"), nullable=False
    )
    sequence: Mapped[int] = mapped_column(nullable=False)
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)
    task_key: Mapped[str | None] = mapped_column(String(32))
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)

    # O índice único também serve para buscar "eventos depois do número N".
    __table_args__ = (UniqueConstraint("analysis_id", "sequence"),)


class LlmCall(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    """Uma chamada ao LLM feita durante uma análise.

    Os tokens ficam vazios (NULL) quando o provedor não os informa: gravar zero
    seria inventar um número.
    """

    __tablename__ = "llm_calls"

    analysis_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("analyses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    task_key: Mapped[str | None] = mapped_column(String(32))  # vazio no plano e no resumo
    agent: Mapped[str] = mapped_column(String(32), nullable=False)
    purpose: Mapped[str] = mapped_column(String(16), nullable=False)
    model: Mapped[str] = mapped_column(String(100), nullable=False)
    input_tokens: Mapped[int | None] = mapped_column()
    output_tokens: Mapped[int | None] = mapped_column()
    duration_ms: Mapped[int] = mapped_column(nullable=False)

    __table_args__ = (
        CheckConstraint(_in("purpose", LLM_PURPOSES), name="purpose_valid"),
        CheckConstraint("input_tokens IS NULL OR input_tokens >= 0", name="input_tokens_valid"),
        CheckConstraint("output_tokens IS NULL OR output_tokens >= 0", name="output_tokens_valid"),
    )
