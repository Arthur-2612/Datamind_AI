"""Esquemas das versões de um dataset (ADR-0020).

Ficam num arquivo próprio porque usam as operações de limpeza de
``services/cleaning.py``, que por sua vez usa ``schemas/dataset.py``: juntar
tudo ali criaria um import circular.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.models import DatasetVersion
from app.schemas.dataset import DatasetProfile, VersionStatus
from app.services.cleaning import Operation, Recipe


class VersionCreate(Recipe):
    """Pedido de limpeza: a receita e, opcionalmente, a versão de partida."""

    # Número da versão base; sem ele, a versão atual.
    base_version: int | None = Field(default=None, ge=1)


class StepChanges(BaseModel):
    """O que uma operação mudou, calculado pelo pandas ao aplicar a receita."""

    operation: str
    changes: dict[str, Any]


class DatasetVersionRead(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: uuid.UUID
    version_number: int
    status: VersionStatus
    error_message: str | None
    row_count: int | None
    column_count: int | None
    # A versão 1 vem do upload: não tem base nem receita.
    base_version: int | None
    operations: list[Operation]
    results: list[StepChanges]
    created_at: datetime

    @classmethod
    def from_version(cls, version: DatasetVersion) -> DatasetVersionRead:
        return cls(**_fields(version))


class DatasetVersionDetail(DatasetVersionRead):
    profile: DatasetProfile | None

    @classmethod
    def from_version(cls, version: DatasetVersion) -> DatasetVersionDetail:
        profile = DatasetProfile.model_validate(version.profile) if version.profile else None
        return cls(**_fields(version), profile=profile)


def _fields(version: DatasetVersion) -> dict[str, Any]:
    meta = version.transformation_metadata or {}
    return {
        "id": version.id,
        "version_number": version.version_number,
        "status": VersionStatus(version.status),
        "error_message": version.error_message,
        "row_count": version.row_count,
        "column_count": version.column_count,
        "base_version": meta.get("base_version"),
        "operations": meta.get("operations", []),
        "results": meta.get("results", []),
        "created_at": version.created_at,
    }
