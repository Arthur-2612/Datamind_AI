"""Modelo recomendado: descrição, gravação no processo filho e hash conferido."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from app.analysis.heavy import HeavyLimits, run_heavy
from app.analysis.tools.ml_engineer import TrainParams, train_models
from app.ml.artifacts import TamperedModelError, file_sha256, load_model, model_key

LIMITS = HeavyLimits(memory_mb=2048, timeout_seconds=120, max_rows=100_000)


def regression_frame() -> pd.DataFrame:
    rng = np.random.default_rng(0)
    x = rng.uniform(0, 10, 200)
    return pd.DataFrame(
        {
            "x": x,
            "color": rng.choice(["red", "blue"], 200),
            "flag": rng.choice([True, False], 200),
            "y": 3 * x + 1,
        }
    )


def test_training_describes_the_recommended_model() -> None:
    result = train_models(regression_frame(), TrainParams(target="y"))
    model = result._model_to_save
    assert model is not None
    info = model.info
    assert info.algorithm == "Linear regression"
    assert info.problem_type == "regression"
    assert info.features == ["x", "color", "flag"]
    assert info.training_rows == 160
    schema = {column.name: column for column in info.input_schema}
    assert schema["x"].type == "number"
    assert 0 <= schema["x"].minimum <= schema["x"].maximum <= 10  # type: ignore[operator]
    assert schema["color"].type == "category"
    assert sorted(schema["color"].categories) == ["blue", "red"]
    assert schema["flag"].type == "boolean"
    metrics = {metric.name: metric for metric in info.metrics}
    assert metrics["Test R²"].value == pytest.approx(1.0)
    assert metrics["Test R²"].higher_is_better is True
    assert metrics["CV RMSE"].higher_is_better is False
    # As métricas guardadas são as mesmas da tabela de comparação.
    comparison = dict(zip(result.tables[0].columns, result.tables[0].rows[1], strict=True))
    assert metrics["Test RMSE"].value == comparison["Test RMSE"]
    # O modelo não vai para o JSON do resultado.
    assert "_model_to_save" not in result.model_dump()


def test_classification_lists_its_classes() -> None:
    rng = np.random.default_rng(1)
    x = rng.normal(size=300)
    frame = pd.DataFrame({"x": x, "label": np.where(x > 0, "yes", "no")})
    model = train_models(frame, TrainParams(target="label"))._model_to_save
    assert model is not None
    assert model.info.classes == ["no", "yes"]
    assert {m.name for m in model.info.metrics} >= {"Test F1 (macro)", "Test accuracy"}


def test_nothing_to_save_when_no_model_beats_the_baseline() -> None:
    rng = np.random.default_rng(2)
    frame = pd.DataFrame({"x": rng.normal(size=200), "y": rng.normal(size=200)})
    assert train_models(frame, TrainParams(target="y"))._model_to_save is None


def test_child_process_saves_the_model_and_returns_its_hash(tmp_path: Path) -> None:
    parquet = tmp_path / "data.parquet"
    regression_frame().to_parquet(parquet)
    model_file = tmp_path / "models" / "m.joblib"

    result = run_heavy(train_models, TrainParams(target="y"), parquet, LIMITS, model_file)
    saved = result._saved_model
    assert saved is not None
    assert saved.sha256 == file_sha256(model_file)
    assert saved.info.algorithm == "Linear regression"

    pipeline = load_model(model_file, saved.sha256)
    row = pd.DataFrame({"x": [2.0], "color": ["red"], "flag": [True]})
    assert pipeline.predict(row)[0] == pytest.approx(7.0)


def test_a_changed_file_is_never_opened(tmp_path: Path) -> None:
    model_file = tmp_path / "m.joblib"
    model_file.write_bytes(b"original")
    expected = file_sha256(model_file)
    model_file.write_bytes(b"tampered")
    with pytest.raises(TamperedModelError):
        load_model(model_file, expected)


def test_model_key_is_built_from_ids_only() -> None:
    import uuid

    project, model = uuid.uuid4(), uuid.uuid4()
    assert model_key(project, model) == f"models/{project}/{model}.joblib"
