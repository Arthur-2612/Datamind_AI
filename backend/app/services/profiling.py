"""Perfil das colunas de um dataset.

Para cada coluna calculamos, com pandas: tipo, valores ausentes, valores
distintos e, conforme o tipo, estatísticas, histograma, valores mais comuns
ou intervalo de datas. Também geramos alertas simples de qualidade.

Tudo aqui é cálculo determinístico: o mesmo arquivo sempre gera o mesmo perfil.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

from app.schemas.dataset import (
    AlertKind,
    ColumnKind,
    ColumnProfile,
    DatasetProfile,
    DateRange,
    Histogram,
    NumericSummary,
    QualityAlert,
    ValueCount,
)

HISTOGRAM_BINS = 10
TOP_VALUES = 5
# Uma coluna de texto é "categórica" se tem até 50 valores distintos
# ou se os distintos são no máximo metade das linhas preenchidas.
CATEGORICAL_MAX_UNIQUE = 50
CATEGORICAL_MAX_RATIO = 0.5
# Alerta quando mais de 20% de uma coluna está vazia.
MISSING_ALERT_PCT = 20.0


def profile_dataframe(frame: pd.DataFrame) -> DatasetProfile:
    columns = [profile_column(str(name), frame[name]) for name in frame.columns]
    duplicate_rows = int(frame.duplicated().sum())
    return DatasetProfile(
        row_count=len(frame),
        column_count=len(frame.columns),
        missing_cells=int(frame.isna().sum().sum()),
        duplicate_rows=duplicate_rows,
        columns=columns,
        alerts=_alerts(columns, duplicate_rows, len(frame)),
    )


def profile_column(name: str, column: pd.Series) -> ColumnProfile:
    filled = column.dropna()
    missing = int(column.isna().sum())
    unique = int(filled.nunique())
    kind = classify(column, unique)

    profile = ColumnProfile(
        name=name,
        kind=kind,
        dtype=str(column.dtype),
        missing=missing,
        missing_pct=_pct(missing, len(column)),
        unique=unique,
    )
    if filled.empty:
        return profile  # coluna toda vazia: não há o que resumir

    if kind is ColumnKind.NUMERIC:
        values = filled.astype("float64")
        values = values[np.isfinite(values)]  # ignora infinito, que não tem média
        if not values.empty:
            profile.numeric = _numeric_summary(values)
            profile.histogram = _histogram(values)
    elif kind is ColumnKind.DATETIME:
        profile.date_range = DateRange(min=filled.min(), max=filled.max())
    else:
        profile.top_values = _top_values(filled)
    return profile


def classify(column: pd.Series, unique: int) -> ColumnKind:
    if pd.api.types.is_bool_dtype(column):
        return ColumnKind.BOOLEAN
    if pd.api.types.is_numeric_dtype(column):
        return ColumnKind.NUMERIC
    if pd.api.types.is_datetime64_any_dtype(column):
        return ColumnKind.DATETIME
    filled = int(column.notna().sum())
    if unique <= CATEGORICAL_MAX_UNIQUE or (filled and unique / filled <= CATEGORICAL_MAX_RATIO):
        return ColumnKind.CATEGORICAL
    return ColumnKind.TEXT


def _numeric_summary(values: pd.Series) -> NumericSummary:
    std = values.std()  # pandas usa o desvio padrão amostral (n - 1)
    return NumericSummary(
        mean=float(values.mean()),
        std=None if math.isnan(std) else float(std),
        min=float(values.min()),
        q1=float(values.quantile(0.25)),
        median=float(values.median()),
        q3=float(values.quantile(0.75)),
        max=float(values.max()),
    )


def _histogram(values: pd.Series) -> Histogram:
    # Se todos os valores forem iguais, uma faixa só basta.
    bins = 1 if values.min() == values.max() else HISTOGRAM_BINS
    counts, edges = np.histogram(values, bins=bins)
    return Histogram(edges=[float(e) for e in edges], counts=[int(c) for c in counts])


def _top_values(filled: pd.Series) -> list[ValueCount]:
    counts = filled.astype("string").value_counts().head(TOP_VALUES)
    return [ValueCount(value=str(value), count=int(count)) for value, count in counts.items()]


def _alerts(columns: list[ColumnProfile], duplicate_rows: int, rows: int) -> list[QualityAlert]:
    alerts: list[QualityAlert] = []
    if duplicate_rows:
        alerts.append(
            QualityAlert(
                kind=AlertKind.DUPLICATE_ROWS,
                column=None,
                message=f"{duplicate_rows} fully repeated row(s).",
            )
        )
    for col in columns:
        if col.missing_pct > MISSING_ALERT_PCT:
            alerts.append(
                QualityAlert(
                    kind=AlertKind.MISSING_VALUES,
                    column=col.name,
                    message=f"{col.missing_pct:.1f}% of the values are empty.",
                )
            )
        if col.unique == 1:
            alerts.append(
                QualityAlert(
                    kind=AlertKind.CONSTANT,
                    column=col.name,
                    message="Every filled value is the same.",
                )
            )
        filled = rows - col.missing
        if _could_be_identifier(col) and filled > 1 and col.unique == filled:
            alerts.append(
                QualityAlert(
                    kind=AlertKind.IDENTIFIER,
                    column=col.name,
                    message="Every row has a different value; it looks like an identifier.",
                )
            )
    return alerts


def _could_be_identifier(col: ColumnProfile) -> bool:
    # Códigos costumam ser texto ("A-102") ou números inteiros (1001, 1002...).
    # Números decimais, como preços, são diferentes entre si naturalmente e não
    # indicam um identificador.
    whole_number = col.kind is ColumnKind.NUMERIC and col.dtype.lower().startswith(("int", "uint"))
    return col.kind is ColumnKind.TEXT or whole_number


def _pct(part: int, total: int) -> float:
    return 0.0 if total == 0 else part / total * 100
