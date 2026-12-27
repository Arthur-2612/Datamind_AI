"""Previsões com os modelos do registro (ADR-0018, item 7).

O caminho é sempre o mesmo:

1. o modelo precisa ser do usuário (404 se não for);
2. os valores são conferidos contra o ``input_schema`` **antes** de abrir o
   arquivo do modelo (``app/ml/predict.py``);
3. o arquivo só é aberto se o hash bater (``app/ml/artifacts.py``);
4. a previsão roda numa thread, uma por vez, para não travar a API.

As previsões não são gravadas: repetir a chamada dá o mesmo resultado.
"""

from __future__ import annotations

import asyncio
import threading
import uuid
from pathlib import Path
from typing import Any

import pandas as pd
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.logging import get_logger
from app.infrastructure.storage import LocalStorage
from app.ml.artifacts import InputColumn, TamperedModelError, load_model
from app.ml.predict import InvalidInputError, Prediction, predict, prepare_record, read_batch
from app.models import MlModel, User
from app.reports.csv_export import to_csv
from app.schemas.ml_model import BatchPredictionResult, ClassProbability, PredictionResult
from app.services.ml_models import get_model
from app.services.reports import file_name

logger = get_logger(__name__)

# Uma previsão por vez na API inteira: cada uma carrega o modelo na memória.
_ONE_AT_A_TIME = threading.Lock()


class InvalidPredictionInputError(AppError):
    status_code = 422
    code = "invalid_input"
    message = "Some values do not match what the model expects."


class ModelUnavailableError(AppError):
    status_code = 409
    code = "model_unavailable"
    message = "The model file could not be opened. Train the model again."


class PredictionFileTooLargeError(AppError):
    status_code = 413
    code = "file_too_large"
    message = "The file is larger than the limit."


def _schema(model: MlModel) -> list[InputColumn]:
    return [InputColumn.model_validate(column) for column in model.input_schema]


def _run(path: Path, sha256: str, frame: pd.DataFrame) -> list[Prediction]:
    with _ONE_AT_A_TIME:
        pipeline = load_model(path, sha256)
        return predict(pipeline, frame)


async def _predict(
    db: AsyncSession, storage: LocalStorage, model: MlModel, frame: pd.DataFrame
) -> list[Prediction]:
    try:
        path = await storage.load(db, model.artifact_path)
        return await asyncio.to_thread(_run, path, model.artifact_sha256, frame)
    except (TamperedModelError, FileNotFoundError):
        # Arquivo sumiu ou foi alterado: nunca abrimos, e isso precisa ser investigado.
        logger.error("model_file_unusable", model_id=str(model.id), exc_info=True)
        raise ModelUnavailableError() from None


def _invalid(exc: InvalidInputError) -> InvalidPredictionInputError:
    return InvalidPredictionInputError(details={"problems": exc.problems})


async def predict_record(
    db: AsyncSession,
    storage: LocalStorage,
    user: User,
    model_id: uuid.UUID,
    values: dict[str, Any],
) -> PredictionResult:
    model = await get_model(db, user, model_id)
    try:
        prepared = prepare_record(_schema(model), values)
    except InvalidInputError as exc:
        raise _invalid(exc) from None
    [result] = await _predict(db, storage, model, prepared.frame)
    return PredictionResult(
        prediction=result.value,
        probabilities=[
            ClassProbability(label=label, probability=chance)
            for label, chance in result.probabilities
        ],
        warnings=prepared.warnings,
    )


async def predict_batch(
    db: AsyncSession,
    storage: LocalStorage,
    user: User,
    model_id: uuid.UUID,
    content: bytes,
    max_rows: int,
) -> BatchPredictionResult:
    """O CSV enviado com as colunas de previsão no fim, mais os avisos."""
    model = await get_model(db, user, model_id)
    try:
        original, prepared = read_batch(_schema(model), content, max_rows)
    except InvalidInputError as exc:
        raise _invalid(exc) from None
    results = await _predict(db, storage, model, prepared.frame)

    output = original.copy()
    name = f"predicted_{model.target_column}"
    while name in output.columns:  # não sobrescreve uma coluna que já veio no arquivo
        name += "_"
    output[name] = [r.value for r in results]
    if model.problem_type == "classification":
        # Chance da classe prevista (a maior de todas).
        output[f"{name}_probability"] = [r.probabilities[0][1] for r in results]
    rows = output.astype(object).where(output.notna(), None).values.tolist()
    return BatchPredictionResult(
        rows=len(output),
        warnings=prepared.warnings,
        file_name=f"{file_name(model.name)}-v{model.model_version}-predictions.csv",
        csv=to_csv(list(output.columns), rows),
    )
