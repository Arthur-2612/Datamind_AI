"""Versões do dataset (ADR-0020): status, versão atual e escolha da versão.

A limpeza que cria versões novas vem depois; aqui a versão 2 é montada à mão
(um Parquet sem a coluna ``preco``) para conferir as regras que valem para
qualquer versão.
"""

from __future__ import annotations

import uuid

import httpx
import pandas as pd
from fastapi import FastAPI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Dataset, DatasetVersion
from app.services.datasets import fail_interrupted
from app.services.ingest import write_parquet
from app.services.profiling import profile_dataframe
from tests.integration.helpers import csrf_headers, register
from tests.integration.test_analyses_api import ready_dataset, start


async def add_version(
    app: FastAPI, db: AsyncSession, dataset_id: str, *, status: str = "ready"
) -> DatasetVersion:
    """Versão 2 feita da versão 1 sem a coluna ``preco``."""
    v1 = await db.scalar(
        select(DatasetVersion).where(DatasetVersion.dataset_id == uuid.UUID(dataset_id))
    )
    assert v1 is not None
    frame = pd.read_parquet(app.state.storage.path(v1.storage_key)).drop(columns=["preco"])
    key = f"datasets/{dataset_id}/v2.parquet"
    write_parquet(frame, app.state.storage.prepare(key))
    profile = profile_dataframe(frame)
    v2 = DatasetVersion(
        dataset_id=v1.dataset_id,
        version_number=2,
        storage_key=key,
        parent_version_id=v1.id,
        status=status,
        row_count=len(frame) if status == "ready" else None,
        column_count=len(frame.columns) if status == "ready" else None,
        profile=profile.model_dump(mode="json") if status == "ready" else None,
    )
    db.add(v2)
    await db.commit()
    return v2


async def test_version_one_keeps_its_own_profile(
    api: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    user = await register(api)
    dataset_id = await ready_dataset(api)
    dataset = await db_session.get(Dataset, uuid.UUID(dataset_id))
    version = await db_session.scalar(
        select(DatasetVersion).where(DatasetVersion.dataset_id == uuid.UUID(dataset_id))
    )
    assert dataset is not None
    assert version is not None
    assert version.status == "ready"
    assert version.parent_version_id is None
    assert str(version.created_by) == user["id"]
    assert (version.row_count, version.column_count) == (6, 5)
    # O dataset guarda uma cópia do perfil da versão atual.
    assert version.profile == dataset.profile


async def test_preview_reads_the_requested_version(
    api: httpx.AsyncClient, app: FastAPI, db_session: AsyncSession
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    await add_version(app, db_session, dataset_id)

    current = await api.get(f"/api/v1/datasets/{dataset_id}/preview")
    assert "preco" not in current.json()["columns"]  # a versão 2 é a atual
    first = await api.get(f"/api/v1/datasets/{dataset_id}/preview", params={"version": 1})
    assert "preco" in first.json()["columns"]  # a versão 1 continua igual

    missing = await api.get(f"/api/v1/datasets/{dataset_id}/preview", params={"version": 7})
    assert missing.status_code == 404


async def test_a_version_that_is_not_ready_is_not_current(
    api: httpx.AsyncClient, app: FastAPI, db_session: AsyncSession
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    await add_version(app, db_session, dataset_id, status="processing")

    current = await api.get(f"/api/v1/datasets/{dataset_id}/preview")
    assert "preco" in current.json()["columns"]  # ainda a versão 1
    pending = await api.get(f"/api/v1/datasets/{dataset_id}/preview", params={"version": 2})
    assert pending.status_code == 409
    assert pending.json()["error"]["code"] == "version_not_ready"


async def test_analyses_use_the_chosen_version(
    api: httpx.AsyncClient, app: FastAPI, db_session: AsyncSession
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    v2 = await add_version(app, db_session, dataset_id)
    v1 = await db_session.scalar(
        select(DatasetVersion).where(
            DatasetVersion.dataset_id == v2.dataset_id, DatasetVersion.version_number == 1
        )
    )
    assert v1 is not None

    # "preco" não existe na versão atual (2), mas existe na versão 1.
    current = await start(api, dataset_id, "machine_learning", target_column="preco")
    assert current.status_code == 422
    assert current.json()["error"]["code"] == "invalid_target"
    chosen = await start(
        api,
        dataset_id,
        "machine_learning",
        target_column="preco",
        dataset_version_id=str(v1.id),
    )
    assert chosen.status_code == 202, chosen.text
    assert chosen.json()["dataset_version_id"] == str(v1.id)

    # Sem escolha, a análise usa a versão atual, e o plano vem do perfil dela.
    plain = await start(api, dataset_id, "data_quality")
    assert plain.json()["dataset_version_id"] == str(v2.id)
    tasks = (await api.get(f"/api/v1/analyses/{plain.json()['id']}")).json()["tasks"]
    overview = next(task for task in tasks if task["tool"] == "column_overview")
    assert overview["status"] == "completed"
    facts = {fact["label"]: fact["value"] for fact in overview["result"]["facts"]}
    assert facts["Columns"] == 4  # a versão 2 não tem "preco"


async def test_a_version_from_another_dataset_is_refused(
    api: httpx.AsyncClient, db_session: AsyncSession
) -> None:
    await register(api)
    first = await ready_dataset(api)
    other = await api.post("/api/v1/projects", json={"name": "Outro"}, headers=csrf_headers(api))
    upload = await api.post(
        f"/api/v1/projects/{other.json()['id']}/datasets",
        files={"file": ("b.csv", b"a,b\n1,2\n3,4\n", "text/csv")},
        headers=csrf_headers(api),
    )
    foreign = await db_session.scalar(
        select(DatasetVersion).where(DatasetVersion.dataset_id == uuid.UUID(upload.json()["id"]))
    )
    assert foreign is not None
    for version_id in (foreign.id, uuid.uuid4()):
        response = await start(api, first, dataset_version_id=str(version_id))
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "invalid_version"


async def test_an_interrupted_version_fails_alone(
    api: httpx.AsyncClient, app: FastAPI, db_session: AsyncSession
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    v2 = await add_version(app, db_session, dataset_id, status="processing")

    assert await fail_interrupted(app.state.session_factory) == 1
    await db_session.refresh(v2)
    assert v2.status == "failed"
    assert v2.error_message
    dataset = await db_session.get(Dataset, uuid.UUID(dataset_id))
    assert dataset is not None
    await db_session.refresh(dataset)
    assert dataset.status == "ready"  # o dataset continua com a versão 1
