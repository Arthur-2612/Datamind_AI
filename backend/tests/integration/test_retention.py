"""Retenção: o que passou do prazo é apagado do banco e do disco (ADR-0019)."""

from __future__ import annotations

import asyncio
import uuid
from datetime import timedelta
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.database.base import utcnow
from app.infrastructure.storage import LocalStorage
from app.models import (
    Analysis,
    AnalysisEvent,
    AuditLog,
    Dataset,
    DatasetVersion,
    MlModel,
    Project,
    UserSession,
)
from app.services import retention
from app.services.retention import RETENTION_LOCK_ID, run_retention
from tests.integration.helpers import csrf_headers, register
from tests.integration.test_conversations_api import project_and_dataset
from tests.integration.test_models_api import PRICES, models, stored_models, train


def files(settings: Settings) -> list[Path]:
    return sorted(p for p in Path(settings.storage_root).rglob("*") if p.is_file())


async def purge(app: FastAPI, days_later: int) -> retention.RetentionResult:
    """Roda a retenção como se hoje fosse daqui a ``days_later`` dias."""
    return await run_retention(
        app.state.session_factory,
        app.state.storage,
        app.state.settings,
        now=utcnow() + timedelta(days=days_later),
    )


async def count(db: AsyncSession, model: type, **where: object) -> int:
    statement = select(func.count()).select_from(model)
    for name, value in where.items():
        statement = statement.where(getattr(model, name) == value)
    return int(await db.scalar(statement) or 0)


@pytest.mark.asyncio
async def test_deleted_project_is_purged_with_its_files_after_the_deadline(
    api: httpx.AsyncClient, app: FastAPI, settings: Settings, db_session: AsyncSession
) -> None:
    await register(api)
    project = await api.post("/api/v1/projects", json={"name": "P"}, headers=csrf_headers(api))
    project_id = project.json()["id"]
    upload = await api.post(
        f"/api/v1/projects/{project_id}/datasets",
        files={"file": ("prices.csv", PRICES, "text/csv")},
        headers=csrf_headers(api),
    )
    await train(api, upload.json()["id"])
    assert len(await models(api)) == 1
    before = files(settings)
    assert len(before) == 3  # original, versão em Parquet e o modelo
    await api.delete(f"/api/v1/projects/{project_id}", headers=csrf_headers(api))

    # Dentro do prazo: nada é apagado.
    early = await purge(app, days_later=29)
    assert early.projects == 0
    assert files(settings) == before

    result = await purge(app, days_later=31)

    assert result.projects == 1
    assert result.files == 3
    assert result.files_failed == 0
    assert files(settings) == []
    # As pastas que ficaram vazias também somem.
    root = Path(settings.storage_root)
    assert list((root / "datasets").iterdir()) == []
    assert list((root / "models").iterdir()) == []
    pid = uuid.UUID(project_id)
    assert await count(db_session, Project, id=pid) == 0
    assert await count(db_session, Dataset, project_id=pid) == 0
    assert await count(db_session, MlModel, project_id=pid) == 0
    assert await count(db_session, Analysis) == 0
    audit = await db_session.scalar(select(AuditLog).where(AuditLog.action == "retention.purged"))
    assert audit is not None
    assert audit.metadata_["projects"] == 1
    assert audit.metadata_["files"] == 3  # arquivos marcados para apagar


@pytest.mark.asyncio
async def test_only_the_deleted_dataset_goes(
    api: httpx.AsyncClient, app: FastAPI, settings: Settings, db_session: AsyncSession
) -> None:
    await register(api)
    project_id, kept = await project_and_dataset(api)
    upload = await api.post(
        f"/api/v1/projects/{project_id}/datasets",
        files={"file": ("other.csv", b"a,b\n1,2\n3,4\n", "text/csv")},
        headers=csrf_headers(api),
    )
    removed = upload.json()["id"]
    await api.delete(f"/api/v1/datasets/{removed}", headers=csrf_headers(api))

    result = await purge(app, days_later=31)

    assert result.datasets == 1
    assert result.projects == 0
    assert await count(db_session, Dataset, id=uuid.UUID(removed)) == 0
    assert await count(db_session, DatasetVersion, dataset_id=uuid.UUID(removed)) == 0
    assert await count(db_session, Dataset, id=uuid.UUID(kept)) == 1
    names = {p.parent.name for p in files(settings)}
    assert names == {kept}  # os arquivos do dataset que ficou continuam lá
    response = await api.get(f"/api/v1/datasets/{kept}/preview")
    assert response.status_code == 200


@pytest.mark.asyncio
async def test_deleted_model_rows_go_after_the_deadline(
    api: httpx.AsyncClient, app: FastAPI, settings: Settings, db_session: AsyncSession
) -> None:
    await register(api)
    project_id, _ = await project_and_dataset(api)
    upload = await api.post(
        f"/api/v1/projects/{project_id}/datasets",
        files={"file": ("prices.csv", PRICES, "text/csv")},
        headers=csrf_headers(api),
    )
    await train(api, upload.json()["id"])
    [model] = await models(api)
    await api.delete(f"/api/v1/models/{model['id']}", headers=csrf_headers(api))
    assert stored_models(settings) == []  # o arquivo sai na hora da exclusão
    assert await count(db_session, MlModel) == 1  # a linha fica até o prazo

    result = await purge(app, days_later=31)

    assert result.models == 1
    assert await count(db_session, MlModel) == 0


@pytest.mark.asyncio
async def test_temporary_records_expire(
    api: httpx.AsyncClient, app: FastAPI, db_session: AsyncSession
) -> None:
    await register(api)
    _, dataset_id = await project_and_dataset(api)
    created = await api.post(
        f"/api/v1/datasets/{dataset_id}/analyses",
        json={"analysis_type": "data_quality"},
        headers=csrf_headers(api),
    )
    analysis_id = uuid.UUID(created.json()["id"])
    assert await count(db_session, AnalysisEvent, analysis_id=analysis_id) > 0

    soon = await purge(app, days_later=10)
    assert (soon.analysis_events, soon.sessions, soon.audit_logs) == (0, 0, 0)

    # A sessão vence em 30 dias e fica guardada mais 30; os eventos ficam 90
    # dias depois do fim da análise; a auditoria, 365 dias.
    later = await purge(app, days_later=400)

    assert later.analysis_events > 0
    assert later.sessions == 1
    assert later.audit_logs > 0
    assert await count(db_session, AnalysisEvent, analysis_id=analysis_id) == 0
    assert await count(db_session, UserSession) == 0
    # A análise e os resultados continuam: só a linha do tempo detalhada sai.
    assert await count(db_session, Analysis, id=analysis_id) == 1


@pytest.mark.asyncio
async def test_only_one_run_at_a_time(migrated_engine: AsyncEngine, settings: Settings) -> None:
    factory = async_sessionmaker(migrated_engine, expire_on_commit=False)
    async with migrated_engine.connect() as holder:
        await holder.begin()
        # Outra cópia da API está no meio de uma execução (com a trava).
        await holder.execute(text("SELECT pg_advisory_xact_lock(:id)"), {"id": RETENTION_LOCK_ID})

        result = await run_retention(factory, LocalStorage(settings.storage_root), settings)

        assert result.skipped is True
        await holder.rollback()


@pytest.mark.asyncio
async def test_the_loop_survives_a_failed_run(
    monkeypatch: pytest.MonkeyPatch, settings: Settings
) -> None:
    calls: list[int] = []

    async def fake_run(*_: object) -> None:
        calls.append(1)
        if len(calls) == 1:
            raise RuntimeError("database down")

    monkeypatch.setattr(retention, "run_retention", fake_run)
    fast = settings.model_copy(update={"retention_interval_hours": 0.00001})  # ~36 ms
    task = asyncio.create_task(
        retention.retention_loop(None, None, fast, first_delay=0)  # type: ignore[arg-type]
    )
    for _ in range(100):
        if len(calls) >= 2:
            break
        await asyncio.sleep(0.02)
    task.cancel()
    assert len(calls) >= 2  # o erro da primeira execução não parou as seguintes
