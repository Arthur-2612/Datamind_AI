"""Formato padrão do resultado de uma ferramenta.

Toda ferramenta devolve um ``ToolResult`` com:

- ``facts``: números soltos e importantes ("Linhas repetidas: 12");
- ``tables``: tabelas prontas para a tela mostrar.

Ter um formato só deixa a interface simples: ela sabe desenhar qualquer
resultado sem conhecer cada ferramenta.
"""

from __future__ import annotations

import math
from datetime import date, datetime
from typing import Any

import numpy as np
import pandas as pd
from pydantic import BaseModel, Field

JsonValue = str | int | float | bool | None


class Fact(BaseModel):
    label: str
    value: JsonValue


class Table(BaseModel):
    title: str
    columns: list[str]
    rows: list[list[JsonValue]]


class ToolResult(BaseModel):
    facts: list[Fact] = Field(default_factory=list)
    tables: list[Table] = Field(default_factory=list)
    # Avisos sobre o próprio cálculo (ex.: "usamos só 20 colunas").
    notes: list[str] = Field(default_factory=list)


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
