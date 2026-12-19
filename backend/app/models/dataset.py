"""Tabelas de datasets.

- ``datasets``: um arquivo enviado pelo usuário dentro de um projeto, com o
  status do processamento e o perfil das colunas.
- ``dataset_versions``: as versões em Parquet geradas a partir do arquivo.
  Nesta fase só existe a versão 1 (o arquivo lido como veio). Nas próximas,
  limpezas feitas pelos agentes vão gerar versões 2, 3... sem apagar as antigas.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, CheckConstraint, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, CreatedAtMixin, TimestampMixin, UUIDPrimaryKeyMixin
from app.models.project import Project


class Dataset(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "datasets"

    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    # Quem enviou. Se o usuário for apagado, o dataset fica sem autor (SET NULL).
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )

    # Sobre o arquivo original
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_format: Mapped[str] = mapped_column(String(16), nullable=False)
    file_size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    checksum_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(255), nullable=False)

    # Resultado do processamento
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    error_message: Mapped[str | None] = mapped_column(String(500))
    row_count: Mapped[int | None] = mapped_column(BigInteger)
    column_count: Mapped[int | None] = mapped_column()
    profile: Mapped[dict[str, Any] | None] = mapped_column(JSONB)

    deleted_at: Mapped[datetime | None] = mapped_column()

    # Carrega o projeto junto (JOIN) para mostrarmos o nome dele nas listas.
    project: Mapped[Project] = relationship(lazy="joined")

    __table_args__ = (
        CheckConstraint(
            "status IN ('uploaded', 'processing', 'ready', 'failed')", name="status_valid"
        ),
        CheckConstraint("file_format IN ('csv', 'xlsx', 'parquet', 'json')", name="format_valid"),
        # Acelera "datasets do projeto X, mais recentes primeiro".
        Index("ix_datasets_project_id_created_at", "project_id", "created_at"),
    )

    @property
    def project_name(self) -> str:
        return self.project.name


class DatasetVersion(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "dataset_versions"

    dataset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False
    )
    version_number: Mapped[int] = mapped_column(nullable=False)
    storage_key: Mapped[str] = mapped_column(String(255), nullable=False)
    row_count: Mapped[int] = mapped_column(BigInteger, nullable=False)

    __table_args__ = (UniqueConstraint("dataset_id", "version_number"),)
