"""Anomaly Detector: valores conferidos à mão e uma anomalia plantada."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from app.analysis.plan import AnalysisType, template_plan, validate_plan
from app.analysis.results import Table, ToolResult
from app.analysis.tools.anomaly_detector import (
    ColumnsParams,
    LofParams,
    ModelParams,
    RobustZParams,
    iqr_outliers,
    isolation_forest,
    local_outlier_factor,
    robust_zscore,
)
from app.analysis.tools.base import ToolError
from app.services.profiling import profile_dataframe


def facts(result: ToolResult) -> dict[str, object]:
    return {fact.label: fact.value for fact in result.facts}


def rows(t: Table) -> list[dict[str, object]]:
    return [dict(zip(t.columns, row, strict=True)) for row in t.rows]


@pytest.fixture
def one_outlier() -> pd.DataFrame:
    # 1..19 e um 100 na 20ª linha.
    return pd.DataFrame({"x": [*range(1, 20), 100]})


def test_iqr_fences(one_outlier: pd.DataFrame) -> None:
    # Quartis (interpolação linear): Q1 = 5,75 e Q3 = 15,25, então IQR = 9,5.
    # Cercas: 5,75 - 14,25 = -8,5 e 15,25 + 14,25 = 29,5. O 100 fica fora,
    # (100 - 15,25) / 9,5 = 8,92 IQRs além do quartil: extremo (alta).
    result = iqr_outliers(one_outlier, ColumnsParams())
    assert facts(result)["Anomalies found"] == 1
    fences = rows(result.tables[0])[0]
    assert (fences["Q1"], fences["Q3"]) == (5.75, 15.25)
    assert (fences["Lower fence"], fences["Upper fence"]) == (-8.5, 29.5)
    assert rows(result.tables[1]) == [
        {
            "Row": 20,
            "IQRs beyond the quartile": 8.92,
            "Severity": "high",
            "Main columns": "x (z = 12.1)",
        }
    ]


def test_robust_zscore(one_outlier: pd.DataFrame) -> None:
    # Mediana = 10,5. Distâncias até a mediana: 0,5 0,5 1,5 1,5 ... 9,5 e 89,5;
    # a mediana delas (MAD) é (4,5 + 5,5) / 2 = 5.  z(100) = 0,6745 * 89,5 / 5 = 12,07
    result = robust_zscore(one_outlier, RobustZParams())
    assert facts(result)["Anomalies found"] == 1
    assert rows(result.tables[0]) == [
        {"Row": 20, "Largest robust z": 12.07, "Severity": "high", "Main columns": "x (z = 12.1)"}
    ]


def test_columns_with_most_values_equal_have_no_fences() -> None:
    # 16 de 20 valores iguais: Q1 = Q3 = 5, então IQR = 0.
    frame = pd.DataFrame({"igual": [5.0] * 16 + [7, 8, 9, 50], "x": range(20)})
    result = iqr_outliers(frame, ColumnsParams())
    assert "Skipped igual: at least half of the values are the same." in result.notes
    assert facts(result)["Anomalies found"] == 0


@pytest.fixture
def planted() -> pd.DataFrame:
    """200 linhas em que y acompanha x, e uma linha (a 101ª) que foge do padrão."""
    rng = np.random.default_rng(0)
    x = rng.normal(50, 5, 200)
    y = 2 * x + rng.normal(0, 1, 200)
    x[100], y[100] = 50, 150  # x comum, mas y muito longe de 2x
    return pd.DataFrame({"x": x, "y": y})


@pytest.mark.parametrize(
    ("run", "params"),
    [
        (isolation_forest, ModelParams(expected_share=0.01)),
        (local_outlier_factor, LofParams(expected_share=0.01)),
    ],
)
def test_multi_column_methods_find_the_planted_row(
    planted: pd.DataFrame, run: object, params: ModelParams
) -> None:
    result = run(planted, params)  # type: ignore[operator]
    found = rows(result.tables[0])
    assert found[0]["Row"] == 101
    assert found[0]["Severity"] == "high"
    assert str(found[0]["Main columns"]).startswith("y (z = ")
    assert facts(result)["Rows checked"] == 200


def test_needs_varying_numbers() -> None:
    with pytest.raises(ToolError, match="no numeric columns"):
        iqr_outliers(pd.DataFrame({"x": [1.0] * 20}), ColumnsParams())


def test_anomaly_template() -> None:
    profile = profile_dataframe(pd.DataFrame({"x": range(30), "nome": ["a", "b", "c"] * 10}))
    plan = template_plan(AnalysisType.ANOMALY_DETECTION, profile)
    assert [t.tool for t in plan.tasks][3:] == [
        "iqr_outliers",
        "robust_zscore",
        "isolation_forest",
        "local_outlier_factor",
    ]
    validated = validate_plan(plan, profile)
    assert [t.spec.heavy for t in validated][3:] == [False, False, True, True]

    no_numbers = profile_dataframe(pd.DataFrame({"nome": ["a", "b"] * 5}))
    assert len(template_plan(AnalysisType.ANOMALY_DETECTION, no_numbers).tasks) == 3


def test_model_methods_draw_unusual_rows_apart() -> None:
    # Uma nuvem perto de (0, 0) e um ponto muito longe.
    rng = np.random.default_rng(0)
    frame = pd.DataFrame(rng.normal(size=(60, 2)), columns=["a", "b"])
    frame.loc[59] = [40.0, 40.0]
    chart = isolation_forest(frame, ModelParams()).charts[0]
    assert chart.kind == "scatter"
    typical, unusual = chart.series
    assert (typical.name, unusual.name) == ("Typical rows", "Unusual rows")
    assert len(typical.x) + len(unusual.x) == 60
    # O ponto plantado está entre os incomuns, e não entre os típicos.
    assert 40.0 in unusual.x
    assert 40.0 not in typical.x


def test_only_the_most_unusual_rows_are_listed() -> None:
    # 300 valores normais e 30 absurdos: todos contam, a tabela mostra 20.
    normal = np.random.default_rng(0).normal(10, 1, 300).clip(7, 13)
    frame = pd.DataFrame({"x": [*normal, *(1_000.0 + i for i in range(30))]})
    for result in (
        iqr_outliers(frame, ColumnsParams()),
        robust_zscore(frame, RobustZParams()),
    ):
        assert facts(result)["Anomalies found"] == 30
        listed = rows(result.tables[-1])
        assert len(listed) == 20
        assert listed[0]["Row"] == 330  # o maior valor vem primeiro
        assert any("of 30 rows" in note for note in result.notes)
