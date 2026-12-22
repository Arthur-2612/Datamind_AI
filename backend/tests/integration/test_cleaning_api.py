"""Limpeza de dados pela API (ADR-0020), com banco, disco e tarefa de verdade.

Como no upload, a tarefa em segundo plano termina antes de o cliente de teste
devolver a resposta: ao consultar a versão logo depois, ela já foi processada.
"""

from __future__ import annotations

import uuid
from pathlib import Path
from typing import Any

import httpx
import pandas as pd
import pytest
from fastapi import FastAPI
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AuditLog, DatasetVersion
from app.services import dataset_versions
from app.services.cleaning import Recipe
from tests.integration.helpers import csrf_headers, register
from tests.integration.test_analyses_api import ready_dataset, start
from tests.integration.test_rate_limits import limit

# Do SALES_CSV: a última linha repete a primeira. Sem ela, preco = 10, 20, 30,
# vazio, 50 -> a média de 10, 20, 30 e 50 é 110 / 4 = 27,5.
RECIPE: list[dict[str, Any]] = [
    {"operation": "remove_duplicate_rows"},
    {"operation": "fill_empty", "column": "preco", "method": "mean"},
    {"operation": "remove_columns", "columns": ["data"]},
]


async def clean(
    api: httpx.AsyncClient, dataset_id: str, operations: list[dict[str, Any]], **extra: Any
) -> httpx.Response:
    return await api.post(
        f"/api/v1/datasets/{dataset_id}/versions",
        json={"operations": operations, **extra},
        headers=csrf_headers(api),
    )


def file_bytes(path: Path) -> bytes:
    # Leitura síncrona fora das funções async (o arquivo é pequeno).
    return path.read_bytes()


async def versions_count(db: AsyncSession, dataset_id: str) -> int:
    return int(
        await db.scalar(
            select(func.count()).where(DatasetVersion.dataset_id == uuid.UUID(dataset_id))
        )
        or 0
    )


@pytest.mark.asyncio
async def test_cleaning_creates_a_new_current_version(
    api: httpx.AsyncClient, app: FastAPI, db_session: AsyncSession
) -> None:
    user = await register(api)
    dataset_id = await ready_dataset(api)

    response = await clean(api, dataset_id, RECIPE)
    assert response.status_code == 202, response.text
    created = response.json()
    assert (created["version_number"], created["status"], created["base_version"]) == (
        2,
        "processing",
        1,
    )

    version = (await api.get(f"/api/v1/datasets/{dataset_id}/versions/2")).json()
    assert version["status"] == "ready"
    assert (version["row_count"], version["column_count"]) == (5, 4)
    assert version["results"] == [
        {"operation": "remove_duplicate_rows", "changes": {"rows_removed": 1}},
        {
            "operation": "fill_empty",
            "changes": {"column": "preco", "cells_filled": 1, "value": 27.5},
        },
        {"operation": "remove_columns", "changes": {"columns_removed": ["data"]}},
    ]
    assert [c["name"] for c in version["profile"]["columns"]] == [
        "regiao",
        "produto",
        "preco",
        "quantidade",
    ]

    # O dataset passa a mostrar a versão nova; a lista vem da mais nova à mais antiga.
    dataset = (await api.get(f"/api/v1/datasets/{dataset_id}")).json()
    assert (dataset["row_count"], dataset["column_count"]) == (5, 4)
    listed = (await api.get(f"/api/v1/datasets/{dataset_id}/versions")).json()
    assert [v["version_number"] for v in listed] == [2, 1]
    assert listed[1]["operations"] == []  # a versão 1 veio do upload

    preview = (await api.get(f"/api/v1/datasets/{dataset_id}/preview")).json()
    assert preview["total_rows"] == 5
    assert 27.5 in [row[preview["columns"].index("preco")] for row in preview["rows"]]

    audit = await db_session.scalar(
        select(AuditLog).where(AuditLog.action == "dataset.version_created")
    )
    assert audit is not None
    assert str(audit.user_id) == user["id"]
    assert audit.metadata_ == {"version_number": 2, "base_version": 1, "operations": 3}


@pytest.mark.asyncio
async def test_the_base_version_stays_intact(
    api: httpx.AsyncClient, app: FastAPI, db_session: AsyncSession
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    v1 = await db_session.scalar(
        select(DatasetVersion).where(DatasetVersion.dataset_id == uuid.UUID(dataset_id))
    )
    assert v1 is not None
    path = Path(app.state.storage.path(v1.storage_key))
    before = file_bytes(path)

    assert (await clean(api, dataset_id, RECIPE)).status_code == 202
    assert file_bytes(path) == before
    first = (await api.get(f"/api/v1/datasets/{dataset_id}/preview", params={"version": 1})).json()
    assert first["total_rows"] == 6
    assert "data" in first["columns"]


@pytest.mark.asyncio
async def test_a_later_cleaning_can_start_from_an_older_version(api: httpx.AsyncClient) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    assert (await clean(api, dataset_id, RECIPE)).status_code == 202

    # A coluna "data" não existe na versão 2, mas existe na 1.
    on_current = await clean(
        api, dataset_id, [{"operation": "remove_columns", "columns": ["data"]}]
    )
    assert on_current.status_code == 422
    from_first = await clean(
        api, dataset_id, [{"operation": "remove_columns", "columns": ["data"]}], base_version=1
    )
    assert from_first.status_code == 202, from_first.text
    third = (await api.get(f"/api/v1/datasets/{dataset_id}/versions/3")).json()
    assert (third["base_version"], third["row_count"], third["column_count"]) == (1, 6, 4)


@pytest.mark.asyncio
async def test_an_invalid_recipe_saves_nothing(
    api: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)

    response = await clean(
        api,
        dataset_id,
        [
            {"operation": "remove_columns", "columns": ["preco"]},
            {"operation": "fill_empty", "column": "preco", "method": "mean"},
            {"operation": "trim_text", "columns": ["quantidade"]},
        ],
    )
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "invalid_recipe"
    assert error["details"]["problems"] == [
        "Step 2 (fill_empty): column 'preco' does not exist at this step.",
        "Step 3 (trim_text): column 'quantidade' is numeric, not text.",
    ]
    # Operação desconhecida: recusada pelo esquema, antes de chegar à receita.
    unknown = await clean(api, dataset_id, [{"operation": "run_python", "code": "1"}])
    assert unknown.status_code == 422

    assert await versions_count(db_session, dataset_id) == 1
    audit = await db_session.scalar(
        select(func.count()).where(AuditLog.action == "dataset.version_created")
    )
    assert audit == 0


@pytest.mark.asyncio
async def test_a_failed_cleaning_leaves_the_dataset_ready(
    api: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)

    # Nenhum produto é número: a conversão esvazia todos, e remover as linhas
    # vazias não deixaria nenhuma. A receita é válida; quem falha é a execução.
    response = await clean(
        api,
        dataset_id,
        [
            {"operation": "convert_type", "column": "produto", "to": "number"},
            {"operation": "remove_rows_with_empty", "columns": ["produto"]},
        ],
    )
    assert response.status_code == 202, response.text
    version = (await api.get(f"/api/v1/datasets/{dataset_id}/versions/2")).json()
    assert version["status"] == "failed"
    assert version["error_message"] == "The cleaning would leave no rows; nothing was saved."

    dataset = (await api.get(f"/api/v1/datasets/{dataset_id}")).json()
    assert (dataset["status"], dataset["row_count"], dataset["column_count"]) == ("ready", 6, 5)
    # A versão atual continua a 1, e as análises também a usam.
    analysis = await start(api, dataset_id)
    assert analysis.json()["dataset_version_number"] == 1
    # Uma versão falha não serve de base.
    retry = await clean(api, dataset_id, RECIPE, base_version=2)
    assert retry.status_code == 409
    assert retry.json()["error"]["code"] == "version_not_ready"


@pytest.mark.asyncio
async def test_an_unexpected_failure_is_recorded(
    api: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)

    def broken(*_: object) -> None:
        raise OSError("disk full")

    monkeypatch.setattr(dataset_versions, "_clean", broken)
    assert (await clean(api, dataset_id, RECIPE)).status_code == 202
    version = (await api.get(f"/api/v1/datasets/{dataset_id}/versions/2")).json()
    assert version["status"] == "failed"
    assert version["error_message"] == dataset_versions.UNEXPECTED  # sem detalhes internos


@pytest.mark.asyncio
async def test_one_cleaning_at_a_time_and_a_version_limit(
    api: httpx.AsyncClient, app: FastAPI, db_session: AsyncSession
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    v1 = await db_session.scalar(
        select(DatasetVersion).where(DatasetVersion.dataset_id == uuid.UUID(dataset_id))
    )
    assert v1 is not None
    pending = DatasetVersion(
        dataset_id=v1.dataset_id,
        version_number=2,
        storage_key=f"datasets/{dataset_id}/v2.parquet",
        parent_version_id=v1.id,
        status="processing",
    )
    db_session.add(pending)
    await db_session.commit()

    busy = await clean(api, dataset_id, RECIPE)
    assert busy.status_code == 409
    assert busy.json()["error"]["code"] == "version_in_progress"

    pending.status = "failed"
    await db_session.commit()
    limit(app, dataset_max_versions=2)
    full = await clean(api, dataset_id, RECIPE)
    assert full.status_code == 409
    assert full.json()["error"]["code"] == "too_many_versions"


@pytest.mark.asyncio
async def test_the_number_of_steps_is_limited(api: httpx.AsyncClient, app: FastAPI) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    limit(app, cleaning_max_operations=2)
    response = await clean(api, dataset_id, [{"operation": "remove_duplicate_rows"}] * 3)
    assert response.status_code == 422
    assert response.json()["error"]["details"]["problems"] == [
        "A cleaning can have at most 2 steps."
    ]


@pytest.mark.asyncio
async def test_other_users_cannot_see_or_clean_the_dataset(api: httpx.AsyncClient) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    assert (await clean(api, dataset_id, RECIPE)).status_code == 202

    api.cookies.clear()
    await register(api, email="bruno@example.com", name="Bruno")
    for response in (
        await api.get(f"/api/v1/datasets/{dataset_id}/versions"),
        await api.get(f"/api/v1/datasets/{dataset_id}/versions/2"),
        await api.get(f"/api/v1/datasets/{dataset_id}/preview", params={"version": 2}),
        await clean(api, dataset_id, RECIPE),
    ):
        assert response.status_code == 404


def test_the_cleaned_file_is_a_real_parquet(tmp_path: Path) -> None:
    # Confere o passo que roda na thread, sem a API: lê, limpa, grava e perfila.
    source = tmp_path / "base.parquet"
    pd.DataFrame({"a": [1.0, None, 3.0], "b": ["x", "y", "y"]}).to_parquet(source)
    recipe = Recipe.model_validate(
        {"operations": [{"operation": "fill_empty", "column": "a", "method": "median"}]}
    )
    rows, columns, profile, results = dataset_versions._clean(
        source, recipe, tmp_path / "v2.parquet"
    )
    assert (rows, columns) == (3, 2)
    assert pd.read_parquet(tmp_path / "v2.parquet")["a"].tolist() == [1.0, 2.0, 3.0]
    assert results[0].changes["cells_filled"] == 1
    assert profile["row_count"] == 3
