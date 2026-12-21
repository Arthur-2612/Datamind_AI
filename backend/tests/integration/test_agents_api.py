"""Monitoramento dos agentes: números calculados das tarefas da pessoa."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import select, update

from app.models import AnalysisTask
from tests.integration.helpers import register
from tests.integration.test_analyses_api import ready_dataset, start

T0 = datetime(2026, 12, 21, 10, 0, tzinfo=UTC)


async def fix_durations(
    app: FastAPI, analysis_id: str, agent: str, durations_ms: list[int]
) -> None:
    """Grava durações conhecidas nas tarefas de um agente; a última vira falha."""
    async with app.state.session_factory() as db:
        ids = list(
            await db.scalars(
                select(AnalysisTask.id)
                .where(
                    AnalysisTask.analysis_id == uuid.UUID(analysis_id),
                    AnalysisTask.agent == agent,
                )
                .order_by(AnalysisTask.position)
            )
        )
        assert len(ids) == len(durations_ms)
        for index, (task_id, ms) in enumerate(zip(ids, durations_ms, strict=True)):
            await db.execute(
                update(AnalysisTask)
                .where(AnalysisTask.id == task_id)
                .values(
                    started_at=T0,
                    finished_at=T0 + timedelta(milliseconds=ms),
                    status="failed" if index == len(ids) - 1 else "completed",
                )
            )
        await db.commit()


@pytest.mark.asyncio
async def test_agent_stats_come_from_the_recorded_tasks(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    analysis_id = (await start(api, dataset_id, "data_quality")).json()["id"]
    # Quatro passos do Data engineer: 100, 200 e 600 ms concluídos, 300 ms com falha.
    await fix_durations(app, analysis_id, "data_engineer", [100, 200, 600, 300])

    response = await api.get("/api/v1/agents")
    assert response.status_code == 200
    stats = {item["agent"]: item for item in response.json()}

    # Todos os agentes aparecem, com as ferramentas do registro.
    assert list(stats) == [
        "data_engineer",
        "data_analyst",
        "statistician",
        "anomaly_detector",
        "ml_engineer",
    ]
    assert "missing_values" in [tool["name"] for tool in stats["data_engineer"]["tools"]]
    assert any(tool["heavy"] for tool in stats["ml_engineer"]["tools"])

    engineer = stats["data_engineer"]
    assert engineer["tasks_completed"] == 3
    assert engineer["tasks_failed"] == 1
    assert engineer["success_rate"] == pytest.approx(0.75)
    # Média e mediana de 100, 200, 300 e 600 ms (falhas também levam tempo).
    assert engineer["mean_duration_ms"] == pytest.approx(300)
    assert engineer["median_duration_ms"] == pytest.approx(250)
    assert engineer["last_run_at"].startswith("2026-12-21T10:00:00.6")

    # Um agente que não rodou fica sem números, em vez de zeros inventados.
    statistician = stats["statistician"]
    assert statistician["tasks_completed"] == 0
    assert statistician["success_rate"] is None
    assert statistician["mean_duration_ms"] is None


@pytest.mark.asyncio
async def test_agent_stats_only_count_the_users_own_tasks(api: httpx.AsyncClient) -> None:
    await register(api, email="ana@example.com")
    dataset_id = await ready_dataset(api)
    await start(api, dataset_id)

    api.cookies.clear()
    await register(api, email="bruno@example.com", name="Bruno")
    stats = (await api.get("/api/v1/agents")).json()
    assert all(item["tasks_completed"] == 0 for item in stats)

    api.cookies.clear()
    assert (await api.get("/api/v1/agents")).status_code == 401
