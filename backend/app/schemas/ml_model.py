"""Formato dos modelos treinados que saem da API (ADR-0018)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.ml.artifacts import InputColumn, Metric


class ModelRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, protected_namespaces=())

    id: uuid.UUID
    project_id: uuid.UUID
    project_name: str
    dataset_id: uuid.UUID
    dataset_name: str
    dataset_version_id: uuid.UUID
    dataset_version_number: int
    # A análise que treinou; vazio se ela foi apagada.
    analysis_id: uuid.UUID | None
    name: str
    model_version: int
    algorithm: str
    problem_type: Literal["classification", "regression"]
    target_column: str
    features: list[str]
    metrics: list[Metric]
    input_schema: list[InputColumn]
    classes: list[str]
    training_rows: int
    created_at: datetime


JsonScalar = str | int | float | bool | None


class PredictionRequest(BaseModel):
    """Um registro do formulário: ``{"values": {"coluna": valor}}``."""

    values: dict[str, JsonScalar] = Field(max_length=500)


class ClassProbability(BaseModel):
    label: str
    probability: float


class PredictionResult(BaseModel):
    # Classificação: a classe prevista (texto). Regressão: o número previsto.
    prediction: str | float | int | bool | None
    probabilities: list[ClassProbability]
    warnings: list[str]


class BatchPredictionResult(BaseModel):
    """O lote previsto: o CSV pronto para baixar e os avisos para mostrar na tela."""

    rows: int
    warnings: list[str]
    file_name: str
    csv: str
