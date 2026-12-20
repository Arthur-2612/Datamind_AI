"""ML Engineer: dados com relação conhecida, para saber o que o modelo deve achar."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from app.analysis.plan import AnalysisType, template_plan, validate_plan
from app.analysis.results import Table, ToolResult
from app.analysis.tools.base import ToolError
from app.analysis.tools.ml_engineer import (
    ClusterParams,
    TrainParams,
    choose_features,
    clustering,
    problem_type,
    recommend,
    train_models,
)
from app.services.profiling import profile_dataframe


def facts(result: ToolResult) -> dict[str, object]:
    return {fact.label: fact.value for fact in result.facts}


def rows(t: Table) -> list[dict[str, object]]:
    return [dict(zip(t.columns, row, strict=True)) for row in t.rows]


def test_problem_type() -> None:
    assert problem_type(pd.Series(np.arange(100.0))) == "regression"
    # Número com poucos valores diferentes (notas de 1 a 5) vira classificação.
    assert problem_type(pd.Series([1, 2, 3, 4, 5] * 10)) == "classification"
    assert problem_type(pd.Series(["a", "b"] * 10)) == "classification"
    assert problem_type(pd.Series([True, False] * 10)) == "classification"


def test_choose_features_skips_identifiers_dates_and_constants() -> None:
    frame = pd.DataFrame(
        {
            "id": [f"c{i}" for i in range(40)],
            "day": pd.date_range("2026-01-01", periods=40),
            "same": [1] * 40,
            "x": range(40),
            "color": ["red", "blue"] * 20,
            "y": range(40),
        }
    )
    features = choose_features(frame, exclude={"y"})
    assert features.all == ["x", "color"]
    assert features.notes == [
        "Not used to predict (dates, identifiers or constant columns): id, day, same."
    ]


def test_regression_finds_the_real_relation() -> None:
    rng = np.random.default_rng(0)
    x = rng.uniform(0, 10, 200)
    frame = pd.DataFrame({"x": x, "noise": rng.normal(size=200), "y": 3 * x + 1})

    result = train_models(frame, TrainParams(target="y"))
    found = facts(result)
    assert found["Problem"] == "regression"
    assert found["Training rows"] == 160
    assert found["Test rows"] == 40
    # y = 3x + 1 sem ruído: a regressão linear acerta e é a mais simples.
    assert found["Recommended model"] == "Linear regression"
    assert found["Test R²"] == pytest.approx(1.0)
    comparison = rows(result.tables[0])
    assert comparison[0]["Model"] == "Baseline (mean)"
    assert comparison[0]["Beats baseline"] is False
    assert all(row["Beats baseline"] for row in comparison[1:])
    importance = rows(result.tables[1])
    assert importance[0]["Column"] == "x"


def test_classification_reports_each_class() -> None:
    rng = np.random.default_rng(1)
    x = rng.normal(size=300)
    frame = pd.DataFrame({"x": x, "label": np.where(x > 0, "yes", "no")})

    result = train_models(frame, TrainParams(target="label"))
    found = facts(result)
    assert found["Problem"] == "classification"
    assert found["Recommended model"] is not None
    assert float(str(found["Test accuracy"])) > 0.9
    per_class = rows(result.tables[-1])
    assert [row["Class"] for row in per_class] == ["no", "yes"]
    assert sum(int(str(row["Test rows"])) for row in per_class) == found["Test rows"]


def test_no_model_beats_a_baseline_on_pure_noise() -> None:
    rng = np.random.default_rng(2)
    frame = pd.DataFrame({"x": rng.normal(size=200), "y": rng.normal(size=200)})
    result = train_models(frame, TrainParams(target="y"))
    assert facts(result)["Recommended model"] is None
    assert any("No model beat the baseline" in note for note in result.notes)
    assert len(result.tables) == 1  # sem importância quando nada funciona


def test_recommend_prefers_the_simpler_model_when_close() -> None:
    comparison = pd.DataFrame(
        {
            "Model": ["Baseline", "Linear", "Forest"],
            "CV F1 (macro)": [0.30, 0.80, 0.82],
            "CV F1 (macro) std": [0.01, 0.03, 0.03],
            "Beats baseline": [False, True, True],
        }
    )
    # 0,82 - 0,80 = 0,02 cabe no desvio padrão de 0,03: fica a mais simples.
    assert recommend(comparison, "CV F1 (macro)", 1) == "Linear"
    comparison.loc[2, "CV F1 (macro)"] = 0.90
    assert recommend(comparison, "CV F1 (macro)", 1) == "Forest"
    # Para o RMSE, menor é melhor.
    rmse = pd.DataFrame(
        {
            "Model": ["Baseline", "Linear", "Forest"],
            "CV RMSE": [10.0, 5.0, 2.0],
            "CV RMSE std": [0.5, 0.5, 0.5],
            "Beats baseline": [False, True, True],
        }
    )
    assert recommend(rmse, "CV RMSE", -1) == "Forest"


def test_time_split_tests_on_the_most_recent_rows() -> None:
    days = pd.date_range("2026-01-01", periods=100)
    frame = pd.DataFrame({"day": days, "x": range(100), "y": [2.0 * i for i in range(100)]})
    # Linhas embaralhadas: a divisão precisa ordenar pela data.
    frame = frame.sample(frac=1, random_state=0)
    result = train_models(frame, TrainParams(target="y", date_column="day"))
    assert facts(result)["Test rows"] == 20
    assert any("Time-ordered split by day" in note for note in result.notes)
    assert facts(result)["Columns used"] == 1  # a data não entra no modelo


def test_target_errors() -> None:
    few = pd.DataFrame({"x": range(10), "y": ["a"] * 5 + ["b"] * 5})
    with pytest.raises(ToolError, match="at least 30 rows"):
        train_models(few, TrainParams(target="y"))
    one_class = pd.DataFrame({"x": range(40), "y": ["a"] * 38 + ["b"] * 2})
    with pytest.raises(ToolError, match="two classes"):
        train_models(one_class, TrainParams(target="y"))


def test_clustering_finds_planted_groups() -> None:
    rng = np.random.default_rng(3)
    centers = [(0, 0), (10, 10), (0, 10)]
    points = np.vstack([rng.normal(center, 0.5, size=(40, 2)) for center in centers])
    frame = pd.DataFrame(points, columns=["a", "b"])

    result = clustering(frame, ClusterParams())
    found = facts(result)
    assert found["Groups found"] == 3
    assert float(str(found["Silhouette"])) > 0.8
    groups = rows(result.tables[1])
    assert sorted(int(str(g["Rows"])) for g in groups) == [40, 40, 40]


def test_template_uses_the_target_or_clusters() -> None:
    frame = pd.DataFrame({"x": range(40), "y": range(40)})
    profile = profile_dataframe(frame)
    with_target = template_plan(AnalysisType.MACHINE_LEARNING, profile, "y")
    assert len(validate_plan(with_target, profile)) == len(with_target.tasks)
    assert [t.tool for t in with_target.tasks][-1] == "train_models"
    without = template_plan(AnalysisType.MACHINE_LEARNING, profile)
    assert [t.tool for t in without.tasks][-1] == "clustering"
