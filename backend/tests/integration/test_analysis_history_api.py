"""Histórico de análises: filtros, páginas e privacidade."""

from __future__ import annotations

import httpx
import pytest

from tests.integration.helpers import csrf_headers, register
from tests.integration.test_analyses_api import SALES_CSV, start


async def dataset_in(api: httpx.AsyncClient, project: str) -> tuple[str, str]:
    """Cria um projeto com um dataset pronto; devolve (project_id, dataset_id)."""
    created = await api.post("/api/v1/projects", json={"name": project}, headers=csrf_headers(api))
    project_id: str = created.json()["id"]
    upload = await api.post(
        f"/api/v1/projects/{project_id}/datasets",
        files={"file": ("vendas.csv", SALES_CSV, "text/csv")},
        headers=csrf_headers(api),
    )
    return project_id, upload.json()["id"]


async def ids(api: httpx.AsyncClient, **params: str | int) -> list[str]:
    response = await api.get("/api/v1/analyses", params=params)
    assert response.status_code == 200
    return [item["id"] for item in response.json()]


@pytest.mark.asyncio
async def test_history_filters_by_project_dataset_type_and_status(api: httpx.AsyncClient) -> None:
    await register(api)
    north, north_dataset = await dataset_in(api, "Norte")
    _, south_dataset = await dataset_in(api, "Sul")
    exploratory = (await start(api, north_dataset)).json()["id"]
    quality = (await start(api, north_dataset, "data_quality")).json()["id"]
    other = (await start(api, south_dataset)).json()["id"]

    # Sem filtro: todas, da mais nova para a mais antiga.
    assert await ids(api) == [other, quality, exploratory]
    assert await ids(api, project_id=north) == [quality, exploratory]
    assert await ids(api, dataset_id=south_dataset) == [other]
    assert await ids(api, analysis_type="data_quality") == [quality]
    assert await ids(api, status="completed", project_id=north) == [quality, exploratory]
    assert await ids(api, status="failed") == []

    # Páginas: limit e offset percorrem a mesma ordem sem repetir.
    assert await ids(api, limit=2) == [other, quality]
    assert await ids(api, limit=2, offset=2) == [exploratory]

    assert (await api.get("/api/v1/analyses", params={"limit": 0})).status_code == 422
    assert (await api.get("/api/v1/analyses", params={"limit": 201})).status_code == 422
    assert (await api.get("/api/v1/analyses", params={"status": "lost"})).status_code == 422


@pytest.mark.asyncio
async def test_history_filters_never_reach_other_users(api: httpx.AsyncClient) -> None:
    await register(api, email="ana@example.com")
    project_id, dataset_id = await dataset_in(api, "Norte")
    await start(api, dataset_id)

    api.cookies.clear()
    await register(api, email="bruno@example.com", name="Bruno")
    assert await ids(api, project_id=project_id) == []
    assert await ids(api, dataset_id=dataset_id) == []
