"""Perfil de colunas. Os valores esperados foram calculados à mão."""

from __future__ import annotations

import pandas as pd
import pytest

from app.schemas.dataset import AlertKind, ColumnKind
from app.services.profiling import profile_dataframe


def test_numeric_column_statistics() -> None:
    frame = pd.DataFrame({"x": [1.0, 2.0, 3.0, 4.0, None]})

    column = profile_dataframe(frame).columns[0]

    assert column.kind is ColumnKind.NUMERIC
    assert column.missing == 1
    assert column.missing_pct == pytest.approx(20.0)
    assert column.unique == 4
    assert column.numeric is not None
    assert column.numeric.mean == pytest.approx(2.5)
    # Desvio padrão amostral de 1, 2, 3, 4 = raiz(1,6667) = 1,2910
    assert column.numeric.std == pytest.approx(1.2909944)
    assert (column.numeric.min, column.numeric.median, column.numeric.max) == (1.0, 2.5, 4.0)
    assert (column.numeric.q1, column.numeric.q3) == (1.75, 3.25)
    assert column.histogram is not None
    assert sum(column.histogram.counts) == 4
    assert len(column.histogram.edges) == 11


def test_categorical_text_and_dates() -> None:
    frame = pd.DataFrame(
        {
            "estado": ["SP", "RJ", "SP", "SP"],
            "dia": pd.to_datetime(["2026-01-02", "2026-01-01", "2026-03-01", None]),
            "ativo": [True, False, True, True],
        }
    )

    profile = profile_dataframe(frame)
    estado, dia, ativo = profile.columns

    assert estado.kind is ColumnKind.CATEGORICAL
    assert estado.top_values is not None
    assert [(v.value, v.count) for v in estado.top_values] == [("SP", 3), ("RJ", 1)]
    assert dia.kind is ColumnKind.DATETIME
    assert dia.date_range is not None
    assert dia.date_range.min.date().isoformat() == "2026-01-01"
    assert dia.date_range.max.date().isoformat() == "2026-03-01"
    assert ativo.kind is ColumnKind.BOOLEAN


def test_dataset_totals_and_quality_alerts() -> None:
    frame = pd.DataFrame(
        {
            "codigo": [f"id-{i}" for i in range(60)] + ["id-0"],
            "pais": ["BR"] * 61,
            "nota": [None] * 30 + [1.0] * 31,
        }
    )
    frame.loc[60] = frame.loc[0]  # última linha igual à primeira

    profile = profile_dataframe(frame)
    kinds = {(a.kind, a.column) for a in profile.alerts}

    assert profile.row_count == 61
    assert profile.column_count == 3
    assert profile.missing_cells == 31  # 30 nulos + a linha copiada da primeira (nota nula)
    assert profile.duplicate_rows == 1
    assert (AlertKind.DUPLICATE_ROWS, None) in kinds
    assert (AlertKind.CONSTANT, "pais") in kinds
    assert (AlertKind.MISSING_VALUES, "nota") in kinds


def test_identifier_alert_for_unique_text() -> None:
    frame = pd.DataFrame({"email": [f"pessoa{i}@ex.com" for i in range(100)]})
    profile = profile_dataframe(frame)
    assert profile.columns[0].kind is ColumnKind.TEXT
    assert [a.kind for a in profile.alerts] == [AlertKind.IDENTIFIER]


def test_identifier_alert_for_unique_whole_numbers_but_not_decimals() -> None:
    frame = pd.DataFrame(
        {
            "cliente_id": range(1000, 1100),
            "preco": [i + 0.5 for i in range(100)],  # todos diferentes, mas é medida
        }
    )
    profile = profile_dataframe(frame)
    assert [(a.kind, a.column) for a in profile.alerts] == [(AlertKind.IDENTIFIER, "cliente_id")]


def test_matches_pandas_describe_on_a_larger_sample() -> None:
    values = pd.Series(range(1, 1001), dtype="float64") ** 0.5
    column = profile_dataframe(pd.DataFrame({"v": values})).columns[0]
    expected = values.describe()
    assert column.numeric is not None
    assert column.numeric.mean == pytest.approx(expected["mean"])
    assert column.numeric.std == pytest.approx(expected["std"])
    assert column.numeric.q1 == pytest.approx(expected["25%"])
    assert column.numeric.q3 == pytest.approx(expected["75%"])
