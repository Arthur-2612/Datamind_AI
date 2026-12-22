"""Formato dos dados de datasets que saem da API.

O perfil (DatasetProfile) é calculado uma vez, quando o arquivo é processado,
e guardado no banco em JSON. Todos os números vêm do pandas; nada é estimado
ou inventado.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from enum import StrEnum
from typing import Any

from pydantic import BaseModel, ConfigDict


class DatasetStatus(StrEnum):
    UPLOADED = "uploaded"  # arquivo recebido, aguardando processamento
    PROCESSING = "processing"  # lendo o arquivo e calculando o perfil
    READY = "ready"  # pronto para explorar
    FAILED = "failed"  # não foi possível ler; veja error_message


class VersionStatus(StrEnum):
    """Status de uma versão do dataset (ADR-0020)."""

    PROCESSING = "processing"  # aplicando a limpeza e calculando o perfil
    READY = "ready"
    FAILED = "failed"  # a versão falhou; o dataset continua com a anterior


class FileFormat(StrEnum):
    CSV = "csv"
    XLSX = "xlsx"
    PARQUET = "parquet"
    JSON = "json"


class ColumnKind(StrEnum):
    NUMERIC = "numeric"
    CATEGORICAL = "categorical"  # poucos valores diferentes (ex.: estado, categoria)
    TEXT = "text"  # muitos valores diferentes (ex.: nome, comentário)
    DATETIME = "datetime"
    BOOLEAN = "boolean"


class NumericSummary(BaseModel):
    mean: float
    std: float | None  # desvio padrão amostral; None quando há só um valor
    min: float
    q1: float
    median: float
    q3: float
    max: float


class Histogram(BaseModel):
    edges: list[float]  # limites das faixas (um a mais que counts)
    counts: list[int]  # quantos valores caíram em cada faixa


class ValueCount(BaseModel):
    value: str
    count: int


class DateRange(BaseModel):
    min: datetime
    max: datetime


class ColumnProfile(BaseModel):
    name: str
    kind: ColumnKind
    dtype: str  # tipo interno do pandas, útil para depurar
    missing: int
    missing_pct: float  # de 0 a 100
    unique: int
    numeric: NumericSummary | None = None
    histogram: Histogram | None = None
    top_values: list[ValueCount] | None = None
    date_range: DateRange | None = None


class AlertKind(StrEnum):
    MISSING_VALUES = "missing_values"
    CONSTANT = "constant"
    DUPLICATE_ROWS = "duplicate_rows"
    IDENTIFIER = "identifier"


class QualityAlert(BaseModel):
    kind: AlertKind
    column: str | None
    message: str


class DatasetProfile(BaseModel):
    row_count: int
    column_count: int
    missing_cells: int
    duplicate_rows: int
    columns: list[ColumnProfile]
    alerts: list[QualityAlert]


class DatasetRead(BaseModel):
    """Resumo de um dataset (usado nas listas)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    project_name: str
    original_filename: str
    file_format: FileFormat
    file_size: int
    status: DatasetStatus
    error_message: str | None
    row_count: int | None
    column_count: int | None
    created_at: datetime
    updated_at: datetime


class DatasetDetail(DatasetRead):
    """Dataset completo, com o perfil das colunas quando estiver pronto."""

    profile: DatasetProfile | None


class DatasetPreview(BaseModel):
    """Uma "página" de linhas do dataset."""

    columns: list[str]
    rows: list[list[Any]]
    offset: int
    limit: int
    total_rows: int


class OverviewStats(BaseModel):
    project_count: int
    dataset_count: int
    ready_dataset_count: int
    recent_datasets: list[DatasetRead]
