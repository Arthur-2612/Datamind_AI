"""Registro de modelos: o treino registra o modelo recomendado, com versões."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import httpx
import pytest

from app.core.config import Settings
from app.ml.artifacts import file_sha256
from tests.integration.helpers import csrf_headers, register
from tests.integration.test_analyses_api import detail, ready_dataset, start, task

# preco = 10 x quantidade: a regressão linear acerta e é recomendada.
PRICES = "\n".join(
    ["quantidade,cor,preco"]
    + [f"{i % 17},{'azul' if i % 2 else 'verde'},{10 * (i % 17)}" for i in range(60)]
).encode()


def stored_models(settings: Settings) -> list[Path]:
    """Arquivos de modelo gravados no storage do teste."""
    return list(Path(settings.storage_root).glob("models/*/*.joblib"))


async def train(api: httpx.AsyncClient, dataset_id: str) -> dict[str, Any]:
    response = await start(api, dataset_id, "machine_learning", target_column="preco")
    analysis = await detail(api, response.json()["id"])
    assert analysis["status"] == "completed"
    return analysis


async def models(api: httpx.AsyncClient, **params: str) -> list[dict[str, Any]]:
    response = await api.get("/api/v1/models", params=params)
    assert response.status_code == 200
    body: list[dict[str, Any]] = response.json()
    return body


@pytest.mark.asyncio
async def test_training_registers_the_recommended_model(
    api: httpx.AsyncClient, settings: Settings
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api, PRICES)
    analysis = await train(api, dataset_id)

    [model] = await models(api)
    assert model["name"] == "preco"
    assert model["model_version"] == 1
    assert model["algorithm"] == "Linear regression"
    assert model["problem_type"] == "regression"
    assert model["analysis_id"] == analysis["id"]
    assert model["dataset_name"] == "vendas.csv"
    assert model["dataset_version_number"] == 1
    assert model["features"] == ["quantidade", "cor"]
    assert [c["type"] for c in model["input_schema"]] == ["number", "category"]
    assert model["training_rows"] == 48
    metrics = {m["name"]: m for m in model["metrics"]}
    assert metrics["Test R²"]["value"] == pytest.approx(1.0)
    assert "artifact_path" not in model
    assert "artifact_sha256" not in model

    # O arquivo existe no storage e o passo do treino avisa onde o modelo foi parar.
    assert [f.stem for f in stored_models(settings)] == [model["id"]]
    notes = task(analysis, "train_models")["result"]["notes"]
    assert "Saved to the model registry as preco version 1." in notes

    assert (await api.get(f"/api/v1/models/{model['id']}")).json()["id"] == model["id"]


@pytest.mark.asyncio
async def test_each_training_creates_a_new_version(
    api: httpx.AsyncClient, settings: Settings
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api, PRICES)
    await train(api, dataset_id)
    await train(api, dataset_id)
    newest, oldest = await models(api)
    assert (newest["model_version"], oldest["model_version"]) == (2, 1)

    # Excluir esconde o modelo e apaga o arquivo; o número da versão não volta.
    stored = Path(settings.storage_root) / f"models/{newest['project_id']}/{newest['id']}.joblib"
    assert file_sha256(stored)  # existe antes de excluir
    response = await api.delete(f"/api/v1/models/{newest['id']}", headers=csrf_headers(api))
    assert response.status_code == 204
    assert not stored.exists()
    assert [m["id"] for m in await models(api)] == [oldest["id"]]
    assert (await api.get(f"/api/v1/models/{newest['id']}")).status_code == 404

    await train(api, dataset_id)
    assert [m["model_version"] for m in await models(api)] == [3, 1]


@pytest.mark.asyncio
async def test_no_model_is_registered_when_nothing_beats_the_baseline(
    api: httpx.AsyncClient, settings: Settings
) -> None:
    # O alvo não tem relação com a outra coluna: nada vence o baseline.
    lines = ["ruido,alvo"] + [f"{(i * 7) % 13},{(i * 11) % 29}" for i in range(80)]
    await register(api)
    dataset_id = await ready_dataset(api, "\n".join(lines).encode())
    analysis = await train_target(api, dataset_id, "alvo")
    facts = {f["label"]: f["value"] for f in task(analysis, "train_models")["result"]["facts"]}
    assert facts["Recommended model"] is None
    assert await models(api) == []
    assert stored_models(settings) == []


async def train_target(api: httpx.AsyncClient, dataset_id: str, target: str) -> dict[str, Any]:
    response = await start(api, dataset_id, "machine_learning", target_column=target)
    return await detail(api, response.json()["id"])


@pytest.mark.asyncio
async def test_models_are_private(api: httpx.AsyncClient) -> None:
    await register(api, email="ana@example.com")
    dataset_id = await ready_dataset(api, PRICES)
    await train(api, dataset_id)
    [model] = await models(api)

    api.cookies.clear()
    await register(api, email="bruno@example.com", name="Bruno")
    assert await models(api) == []
    assert await models(api, project_id=model["project_id"]) == []
    assert (await api.get(f"/api/v1/models/{model['id']}")).status_code == 404
    response = await api.delete(f"/api/v1/models/{model['id']}", headers=csrf_headers(api))
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "model_not_found"

    api.cookies.clear()
    assert (await api.get("/api/v1/models")).status_code == 401
