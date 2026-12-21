"""Limites por usuário nas ações caras e o limite geral da API (ADR-0019)."""

from __future__ import annotations

import httpx
import pytest
from fastapi import FastAPI

from app.core.config import Settings
from tests.integration.helpers import csrf_headers, register
from tests.integration.test_analyses_api import ready_dataset, start
from tests.integration.test_models_api import PRICES, models, train


def limit(app: FastAPI, **values: int) -> None:
    """Troca limites das configurações só para este teste."""
    settings: Settings = app.state.settings
    for name, value in values.items():
        setattr(settings, name, value)


def assert_limited(response: httpx.Response) -> None:
    assert response.status_code == 429, response.text
    body = response.json()["error"]
    assert body["code"] == "rate_limited"
    assert body["message"].startswith("Too many requests. Try again in ")
    wait = int(response.headers["Retry-After"])
    assert 0 < wait <= 3600
    assert body["details"]["retry_after_seconds"] == wait


@pytest.mark.asyncio
async def test_uploads_are_limited_per_user(api: httpx.AsyncClient, app: FastAPI) -> None:
    limit(app, rate_limit_uploads_per_hour=2)
    await register(api, email="ana@example.com")
    project = await api.post("/api/v1/projects", json={"name": "P"}, headers=csrf_headers(api))

    async def upload() -> httpx.Response:
        return await api.post(
            f"/api/v1/projects/{project.json()['id']}/datasets",
            files={"file": ("x.csv", b"a,b\n1,2\n", "text/csv")},
            headers=csrf_headers(api),
        )

    assert (await upload()).status_code == 202
    assert (await upload()).status_code == 202
    response = await upload()
    assert_limited(response)
    assert int(response.headers["Retry-After"]) > 60  # janela de uma hora

    # O limite é de cada pessoa: outra conta continua podendo enviar.
    api.cookies.clear()
    await register(api, email="bruno@example.com", name="Bruno")
    await ready_dataset(api)


@pytest.mark.asyncio
async def test_analyses_are_limited_per_user(api: httpx.AsyncClient, app: FastAPI) -> None:
    limit(app, rate_limit_analyses_per_hour=1)
    await register(api)
    dataset_id = await ready_dataset(api)
    assert (await start(api, dataset_id)).status_code == 202
    assert_limited(await start(api, dataset_id))


@pytest.mark.asyncio
async def test_predictions_and_exports_are_limited(api: httpx.AsyncClient, app: FastAPI) -> None:
    await register(api)
    dataset_id = await ready_dataset(api, PRICES)
    analysis = await train(api, dataset_id)
    [model] = await models(api)
    limit(app, rate_limit_predictions_per_minute=1, rate_limit_exports_per_minute=1)

    url = f"/api/v1/models/{model['id']}/predict"
    payload = {"values": {"quantidade": 3, "cor": "azul"}}
    assert (await api.post(url, json=payload, headers=csrf_headers(api))).status_code == 200
    assert_limited(await api.post(url, json=payload, headers=csrf_headers(api)))
    # Previsão de arquivo usa o mesmo limite.
    batch = await api.post(
        f"{url}/batch",
        files={"file": ("rows.csv", b"quantidade,cor\n1,azul\n", "text/csv")},
        headers=csrf_headers(api),
    )
    assert_limited(batch)

    download = f"/api/v1/reports/{analysis['id']}/download"
    assert (await api.get(download, params={"format": "pdf"})).status_code == 200
    assert_limited(await api.get(download, params={"format": "pdf"}))


@pytest.mark.asyncio
async def test_whole_api_is_limited_by_user_or_ip(api: httpx.AsyncClient, app: FastAPI) -> None:
    limit(app, rate_limit_api_per_minute=3)
    # Sem login, conta pelo IP.
    for _ in range(3):
        assert (await api.get("/api/v1/system/capabilities")).status_code == 200
    assert_limited(await api.get("/api/v1/system/capabilities"))

    # Com login, cada usuário tem a própria conta (o cadastro ainda contou pelo IP,
    # que já estourou, então trocamos o limite antes).
    limit(app, rate_limit_api_per_minute=100)
    await register(api)
    limit(app, rate_limit_api_per_minute=3)
    for _ in range(3):
        assert (await api.get("/api/v1/projects")).status_code == 200
    assert_limited(await api.get("/api/v1/projects"))


@pytest.mark.asyncio
async def test_limits_fail_open_when_redis_is_down(api: httpx.AsyncClient, app: FastAPI) -> None:
    from redis.asyncio import Redis

    from app.infrastructure.rate_limit import RateLimiter

    limit(app, rate_limit_api_per_minute=1)
    # Um Redis numa porta onde nada escuta: o limitador deixa passar (ADR-0004).
    broken = Redis.from_url("redis://localhost:1/0", socket_connect_timeout=0.2)
    app.state.rate_limiter = RateLimiter(broken)
    try:
        for _ in range(3):
            assert (await api.get("/api/v1/system/capabilities")).status_code == 200
    finally:
        await broken.aclose()
