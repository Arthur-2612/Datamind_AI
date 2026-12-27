"""Arquivos com cópia no banco (ADR-0024): o disco some e nada se perde.

O plano grátis do Render apaga o disco quando o serviço dorme. Estes testes
apagam a pasta de arquivos no meio do uso, como ele faz.
"""

from __future__ import annotations

import shutil
import uuid

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.infrastructure.storage import DatabaseStorage
from app.models import StoredFile
from tests.integration.helpers import csrf_headers, register
from tests.integration.test_analyses_api import ready_dataset, task
from tests.integration.test_cleaning_api import clean
from tests.integration.test_models_api import PRICES, models, stored_models, train
from tests.integration.test_predictions_api import predict
from tests.integration.test_retention import files, purge


@pytest.fixture
def settings(settings: Settings) -> Settings:
    """As mesmas configurações dos outros testes, com a cópia no banco ligada."""
    return settings.model_copy(update={"storage_backend": "database"})


def erase_disk(settings: Settings) -> None:
    shutil.rmtree(settings.storage_root)
    assert files(settings) == []


async def copies(db: AsyncSession) -> list[str]:
    return list(await db.scalars(select(StoredFile.key).order_by(StoredFile.key)))


async def upload(api: httpx.AsyncClient) -> httpx.Response:
    project = await api.post("/api/v1/projects", json={"name": "P"}, headers=csrf_headers(api))
    return await api.post(
        f"/api/v1/projects/{project.json()['id']}/datasets",
        files={"file": ("prices.csv", PRICES, "text/csv")},
        headers=csrf_headers(api),
    )


async def test_everything_still_works_after_the_disk_is_erased(
    api: httpx.AsyncClient, settings: Settings, db_session: AsyncSession
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api, PRICES)
    url = f"/api/v1/datasets/{dataset_id}/preview"
    before = (await api.get(url)).json()
    assert before["total_rows"] > 0
    assert await copies(db_session) == [
        f"datasets/{dataset_id}/original.csv",
        f"datasets/{dataset_id}/v1.parquet",
    ]

    # Ver as linhas
    erase_disk(settings)
    assert (await api.get(url)).json() == before
    assert [p.name for p in files(settings)] == ["v1.parquet"]  # voltou para o cache

    # Analisar e treinar
    erase_disk(settings)
    await train(api, dataset_id)
    [model] = await models(api)

    # Prever com um modelo treinado antes de o disco sumir
    erase_disk(settings)
    prediction = await predict(api, model["id"], {"quantidade": 3, "cor": "azul"})
    assert prediction.status_code == 200, prediction.text
    assert prediction.json()["prediction"] == pytest.approx(30)


async def test_cleaning_starts_from_the_copy_in_the_database(
    api: httpx.AsyncClient, settings: Settings, db_session: AsyncSession
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api, PRICES)
    erase_disk(settings)

    response = await clean(api, dataset_id, [{"operation": "remove_duplicate_rows"}])

    assert response.status_code < 300, response.text
    assert f"datasets/{dataset_id}/v2.parquet" in await copies(db_session)


async def test_upload_is_refused_when_the_space_ends(
    api: httpx.AsyncClient, app: FastAPI, settings: Settings, db_session: AsyncSession
) -> None:
    app.state.storage = DatabaseStorage(settings.storage_root, max_total_bytes=10)
    await register(api)

    refused = await upload(api)

    assert refused.status_code == 507
    assert refused.json()["error"]["code"] == "storage_full"
    assert files(settings) == []
    assert await copies(db_session) == []
    assert (await api.get("/api/v1/datasets")).json() == []


async def test_dataset_fails_with_a_reason_when_only_the_original_fits(
    api: httpx.AsyncClient, app: FastAPI, settings: Settings
) -> None:
    app.state.storage = DatabaseStorage(settings.storage_root, max_total_bytes=len(PRICES) + 10)
    await register(api)

    dataset_id = (await upload(api)).json()["id"]

    dataset = (await api.get(f"/api/v1/datasets/{dataset_id}")).json()
    assert dataset["status"] == "failed"
    assert dataset["error_message"] == "This server has no space left for new files."


async def test_training_result_survives_when_the_model_does_not_fit(
    api: httpx.AsyncClient, app: FastAPI, settings: Settings, db_session: AsyncSession
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api, PRICES)
    used = await db_session.scalar(select(func.sum(StoredFile.size)))
    app.state.storage = DatabaseStorage(settings.storage_root, max_total_bytes=int(used or 0))

    analysis = await train(api, dataset_id)

    notes = task(analysis, "train_models")["result"]["notes"]
    assert "The model was not saved because this server has no space left for new files." in notes
    assert await models(api) == []
    assert stored_models(settings) == []


async def test_deleting_and_purging_also_removes_the_copies(
    api: httpx.AsyncClient, app: FastAPI, settings: Settings, db_session: AsyncSession
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api, PRICES)
    await train(api, dataset_id)
    [model] = await models(api)
    assert any("models/" in key for key in await copies(db_session))

    await api.delete(f"/api/v1/models/{model['id']}", headers=csrf_headers(api))
    assert not any("models/" in key for key in await copies(db_session))

    await api.delete(f"/api/v1/datasets/{dataset_id}", headers=csrf_headers(api))
    erase_disk(settings)  # a pasta do dataset nem existe mais
    result = await purge(app, days_later=31)

    assert result.datasets == 1
    assert result.files_failed == 0
    assert await copies(db_session) == []


async def test_missing_copy_does_not_break_the_storage(
    settings: Settings, db_session: AsyncSession
) -> None:
    storage = DatabaseStorage(settings.storage_root, max_total_bytes=1024)
    path = await storage.load(db_session, f"datasets/{uuid.uuid4()}/v1.parquet")
    assert not path.exists()  # quem lê recebe o erro de arquivo ausente
