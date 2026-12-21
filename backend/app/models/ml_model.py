"""Registro de modelos treinados (ADR-0018).

Cada linha é um modelo recomendado por um treino, com o arquivo dele no
storage. O nome é a coluna prevista; cada novo treino do mesmo alvo no mesmo
projeto ganha a versão seguinte (1, 2, 3...). Nada é sobrescrito.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import CheckConstraint, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, CreatedAtMixin, UUIDPrimaryKeyMixin
from app.models.dataset import Dataset, DatasetVersion

PROBLEM_TYPES = ("classification", "regression")


class MlModel(UUIDPrimaryKeyMixin, CreatedAtMixin, Base):
    __tablename__ = "ml_models"

    project_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    dataset_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False
    )
    # A versão exata dos dados do treino (reprodutibilidade).
    dataset_version_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("dataset_versions.id", ondelete="CASCADE"), nullable=False
    )
    # O modelo continua no registro mesmo se a análise que o treinou for apagada.
    analysis_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("analyses.id", ondelete="SET NULL")
    )

    name: Mapped[str] = mapped_column(String(255), nullable=False)
    model_version: Mapped[int] = mapped_column(nullable=False)
    algorithm: Mapped[str] = mapped_column(String(100), nullable=False)
    problem_type: Mapped[str] = mapped_column(String(16), nullable=False)
    target_column: Mapped[str] = mapped_column(String(255), nullable=False)
    features: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    metrics: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    input_schema: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    classes: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    training_rows: Mapped[int] = mapped_column(nullable=False)

    # Chave no storage (montada pelo servidor) e o hash conferido antes de abrir.
    artifact_path: Mapped[str] = mapped_column(String(255), nullable=False)
    artifact_sha256: Mapped[str] = mapped_column(String(64), nullable=False)

    deleted_at: Mapped[datetime | None] = mapped_column()

    dataset: Mapped[Dataset] = relationship(lazy="joined")
    dataset_version: Mapped[DatasetVersion] = relationship(lazy="joined")

    __table_args__ = (
        UniqueConstraint("project_id", "name", "model_version"),
        CheckConstraint(
            f"problem_type IN ({', '.join(repr(t) for t in PROBLEM_TYPES)})",
            name="problem_type_valid",
        ),
        Index("ix_ml_models_project_id_created_at", "project_id", "created_at"),
    )

    @property
    def dataset_name(self) -> str:
        return self.dataset.original_filename

    @property
    def dataset_version_number(self) -> int:
        return self.dataset_version.version_number

    @property
    def project_name(self) -> str:
        return self.dataset.project.name
