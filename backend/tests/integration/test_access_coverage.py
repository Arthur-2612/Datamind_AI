"""Garante que TODA rota respeita o dono do recurso e o token CSRF.

Os testes de cada recurso já verificam o acesso cruzado, mas é fácil criar um
endpoint novo e esquecer o teste. Aqui o teste lê a lista de rotas da própria
API (o schema OpenAPI): uma rota nova que não estiver nas tabelas abaixo faz o
teste falhar, lembrando quem a criou de pensar no escopo do dono.
"""

from __future__ import annotations

import re
from typing import Any

import httpx
import pytest
from fastapi import FastAPI

from tests.integration.helpers import csrf_headers, register
from tests.integration.test_analyses_api import ready_dataset
from tests.integration.test_models_api import PRICES, models, train

# Corpo mínimo e válido de cada rota com parâmetro de recurso. Sem corpo
# válido a API responderia 422 antes de procurar o recurso, e o teste não
# provaria nada sobre o 404.
REQUEST_BODIES: dict[tuple[str, str], dict[str, Any]] = {
    ("PATCH", "/api/v1/projects/{project_id}"): {"json": {"name": "Renamed"}},
    ("POST", "/api/v1/projects/{project_id}/datasets"): {
        "files": {"file": ("data.csv", b"a,b\n1,2\n", "text/csv")}
    },
    ("POST", "/api/v1/datasets/{dataset_id}/analyses"): {"json": {"analysis_type": "exploratory"}},
    ("POST", "/api/v1/datasets/{dataset_id}/versions"): {
        "json": {"operations": [{"operation": "remove_duplicate_rows"}]}
    },
    ("POST", "/api/v1/conversations/{conversation_id}/messages"): {
        "json": {"content": "hi", "dataset_id": "{own_dataset_id}", "analysis_type": "exploratory"}
    },
    ("POST", "/api/v1/models/{model_id}/predict"): {"json": {"values": {"quantidade": 1}}},
    ("POST", "/api/v1/models/{model_id}/predict/batch"): {
        "files": {"file": ("rows.csv", b"quantidade,cor\n1,azul\n", "text/csv")}
    },
    ("GET", "/api/v1/reports/{analysis_id}/download"): {"params": {"format": "pdf"}},
}

# Rotas sem parâmetro de recurso, mas que alteram dados sem login, e por isso
# não exigem o cabeçalho CSRF (não há cookie de sessão para proteger).
CSRF_EXEMPT = {
    ("POST", "/api/v1/auth/register"),
    ("POST", "/api/v1/auth/login"),
    ("POST", "/api/v1/auth/password/forgot"),
    ("POST", "/api/v1/auth/password/reset"),
}

MUTATING = {"POST", "PUT", "PATCH", "DELETE"}


def api_routes(app: FastAPI) -> list[tuple[str, str]]:
    """(método, caminho) de cada rota publicada no schema OpenAPI."""
    paths: dict[str, dict[str, Any]] = app.openapi()["paths"]
    return sorted(
        (method.upper(), path)
        for path, operations in paths.items()
        for method in operations
        if path.startswith("/api/v1/")
    )


def resource_routes(app: FastAPI) -> list[tuple[str, str]]:
    return [(m, p) for m, p in api_routes(app) if "{" in p]


def fill(template: str, ids: dict[str, str]) -> str:
    return re.sub(r"\{(\w+)\}", lambda match: ids[match.group(1)], template)


def fill_body(value: Any, ids: dict[str, str]) -> Any:
    if isinstance(value, str):
        return fill(value, ids)
    if isinstance(value, dict):
        return {key: fill_body(item, ids) for key, item in value.items()}
    return value


async def owner_resources(api: httpx.AsyncClient) -> dict[str, str]:
    """Cria, como Ana, um recurso de cada tipo e devolve os ids."""
    await register(api, email="ana@example.com")
    dataset_id = await ready_dataset(api, PRICES)
    analysis = await train(api, dataset_id)
    [model] = await models(api)
    conversation = await api.post(
        f"/api/v1/projects/{model['project_id']}/conversations", headers=csrf_headers(api)
    )
    sessions = (await api.get("/api/v1/auth/sessions")).json()
    return {
        "project_id": model["project_id"],
        "dataset_id": dataset_id,
        "analysis_id": analysis["id"],
        "model_id": model["id"],
        "conversation_id": conversation.json()["id"],
        "session_id": sessions[0]["id"],
        "number": "1",  # versão 1 do dataset
    }


@pytest.mark.asyncio
async def test_every_resource_route_hides_other_users_resources(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    ids = await owner_resources(api)

    # Bruno entra com a própria conta e tenta usar os recursos da Ana.
    api.cookies.clear()
    await register(api, email="bruno@example.com", name="Bruno")
    ids["own_dataset_id"] = await ready_dataset(api)

    checked = []
    for method, path in resource_routes(app):
        names = set(re.findall(r"\{(\w+)\}", path))
        assert names <= ids.keys(), f"{method} {path}: add its resource to owner_resources()"
        options = fill_body(REQUEST_BODIES.get((method, path), {}), ids)
        response = await api.request(method, fill(path, ids), headers=csrf_headers(api), **options)
        assert response.status_code == 404, f"{method} {path}: {response.status_code}"
        checked.append((method, path))

    # O teste só vale se percorreu as rotas de verdade.
    assert len(checked) >= 20
    unused = set(REQUEST_BODIES) - set(checked)
    assert not unused, f"REQUEST_BODIES lists routes that no longer exist: {unused}"


@pytest.mark.asyncio
async def test_every_state_changing_route_requires_the_csrf_header(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    await register(api)
    ids = dict.fromkeys(
        ["project_id", "dataset_id", "analysis_id", "model_id", "conversation_id", "session_id"],
        "00000000-0000-7000-8000-000000000000",
    )
    checked = []
    for method, path in api_routes(app):
        if method not in MUTATING or (method, path) in CSRF_EXEMPT:
            continue
        # Com o cookie de sessão, mas sem o cabeçalho: tem de ser recusado
        # antes de qualquer outra verificação.
        response = await api.request(method, fill(path, ids))
        assert response.status_code == 403, f"{method} {path}: {response.status_code}"
        assert response.json()["error"]["code"] == "csrf_failed", f"{method} {path}"
        checked.append((method, path))
    assert len(checked) >= 15
