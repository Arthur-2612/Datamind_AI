"""Formato padrão do resultado de uma ferramenta.

Toda ferramenta devolve um ``ToolResult`` com:

- ``facts``: números soltos e importantes ("Linhas repetidas: 12");
- ``tables``: tabelas prontas para a tela mostrar;
- ``charts``: gráficos descritos por dados já calculados (ADR-0016). O backend
  não desenha nada: diz o tipo e os números, e a tela escolhe cores e estilo.

Ter um formato só deixa a interface simples: ela sabe desenhar qualquer
resultado sem conhecer cada ferramenta.
"""

from __future__ import annotations

import math
from datetime import date, datetime
from typing import Any, Literal

import numpy as np
import pandas as pd
from pydantic import BaseModel, Field, PrivateAttr, model_validator

from app.ml.artifacts import ModelToSave, SavedModel

JsonValue = str | int | float | bool | None


class Fact(BaseModel):
    label: str
    value: JsonValue


class Table(BaseModel):
    title: str
    columns: list[str]
    rows: list[list[JsonValue]]


ChartKind = Literal["histogram", "bar", "line", "scatter", "box", "heatmap"]
BOX_POINTS = ["Minimum", "25th percentile", "Median", "75th percentile", "Maximum"]


class Series(BaseModel):
    """Uma sequência de pontos. Cada tipo de gráfico lê x e y do seu jeito:

    - histogram/bar/line/scatter: pares (x, y);
    - box: ``y`` são os 5 números de ``BOX_POINTS`` (``x`` fica vazio);
    - heatmap: cada série é uma linha da grade; ``x`` são as colunas.
    """

    name: str
    x: list[JsonValue] = Field(default_factory=list)
    y: list[JsonValue] = Field(default_factory=list)


class Chart(BaseModel):
    kind: ChartKind
    title: str
    x_label: str = ""
    y_label: str = ""
    series: list[Series]

    @model_validator(mode="after")
    def _check_shape(self) -> Chart:
        for one in self.series:
            if self.kind == "box":
                if len(one.y) != len(BOX_POINTS):
                    raise ValueError("A box needs exactly five numbers.")
            elif len(one.x) != len(one.y):
                raise ValueError(f"Series {one.name!r} has {len(one.x)} x and {len(one.y)} y.")
        return self


class ToolResult(BaseModel):
    facts: list[Fact] = Field(default_factory=list)
    tables: list[Table] = Field(default_factory=list)
    charts: list[Chart] = Field(default_factory=list)
    # Avisos sobre o próprio cálculo (ex.: "usamos só 20 colunas").
    notes: list[str] = Field(default_factory=list)

    # Campos privados: não vão para o JSON nem para a tela.
    # O treino deixa aqui o modelo recomendado (ainda em memória)...
    _model_to_save: ModelToSave | None = PrivateAttr(default=None)
    # ...e o executor das ferramentas pesadas, depois de gravá-lo, a descrição e o hash.
    _saved_model: SavedModel | None = PrivateAttr(default=None)


def json_value(value: Any) -> JsonValue:
    """Converte valores do pandas/numpy em algo que o JSON aceita."""
    if isinstance(value, np.generic):
        value = value.item()  # número do numpy -> número do Python
    if value is None or value is pd.NA or value is pd.NaT:
        return None
    if isinstance(value, bool | int | str):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None  # JSON não tem NaN nem infinito
    if isinstance(value, datetime | date):
        return value.isoformat()
    return str(value)


def table(title: str, frame: pd.DataFrame) -> Table:
    """Transforma um DataFrame pequeno numa tabela do resultado."""
    return Table(
        title=title,
        columns=[str(c) for c in frame.columns],
        rows=[[json_value(v) for v in row] for row in frame.itertuples(index=False)],
    )
