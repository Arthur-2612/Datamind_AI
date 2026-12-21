"""Fluxo completo de datasets com PostgreSQL de verdade.

O processamento em segundo plano roda logo depois da resposta; o cliente de
teste só devolve a resposta quando a tarefa termina, então ao consultar o
dataset em seguida ele já está processado.
"""

from __future__ import annotations

import io
from typing import Any

import httpx
import pandas as pd
import pytest
from fastapi import FastAPI

from app.models import Dataset
from app.services.datasets import INTERRUPTED, fail_interrupted
from tests.integration.helpers import csrf_headers, register

SALES_CSV = (
    "produto;categoria;preco;quantidade;data\n"
    "Café;bebida;10,5;3;2026-01-05\n"
    "Pão;padaria;2,25;10;2026-01-05\n"
    "Leite;bebida;5;;2026-01-06\n"
    "Bolo;padaria;30;1;2026-01-07\n"
).encode("latin-1")


async def new_project(api: httpx.AsyncClient, name: str = "Vendas") -> str:
    response = await api.post("/api/v1/projects", json={"name": name}, headers=csrf_headers(api))
    project_id: str = response.json()["id"]
    return project_id


async def upload(
    api: httpx.AsyncClient, project_id: str, filename: str, content: bytes
) -> httpx.Response:
    return await api.post(
        f"/api/v1/projects/{project_id}/datasets",
        files={"file": (filename, content, "application/octet-stream")},
        headers=csrf_headers(api),
    )


async def upload_ready(api: httpx.AsyncClient, project_id: str) -> dict[str, Any]:
    response = await upload(api, project_id, "vendas.csv", SALES_CSV)
    assert response.status_code == 202, response.text
    detail = (await api.get(f"/api/v1/datasets/{response.json()['id']}")).json()
    assert detail["status"] == "ready", detail
    return dict(detail)


async def test_upload_is_processed_and_profiled(api: httpx.AsyncClient) -> None:
    await register(api)
    project_id = await new_project(api)

    response = await upload(api, project_id, "vendas.csv", SALES_CSV)

    assert response.status_code == 202
    assert response.json()["status"] == "uploaded"
    assert response.json()["project_name"] == "Vendas"

    detail = (await api.get(f"/api/v1/datasets/{response.json()['id']}")).json()
    assert detail["status"] == "ready"
    assert (detail["row_count"], detail["column_count"]) == (4, 5)

    # Confere o perfil contra o pandas lendo o mesmo arquivo de forma independente.
    expected = pd.read_csv(io.BytesIO(SALES_CSV), sep=";", decimal=",", encoding="latin-1")
    columns = {c["name"]: c for c in detail["profile"]["columns"]}
    assert columns["preco"]["kind"] == "numeric"
    assert columns["preco"]["numeric"]["mean"] == pytest.approx(expected["preco"].mean())
    assert columns["preco"]["numeric"]["std"] == pytest.approx(expected["preco"].std())
    assert columns["quantidade"]["missing"] == 1
    assert columns["categoria"]["kind"] == "categorical"
    assert columns["data"]["kind"] == "datetime"
    assert columns["produto"]["top_values"][0]["value"] in {"Café", "Pão", "Leite", "Bolo"}


async def test_preview_returns_pages(api: httpx.AsyncClient) -> None:
    await register(api)
    dataset = await upload_ready(api, await new_project(api))

    page = (await api.get(f"/api/v1/datasets/{dataset['id']}/preview?offset=1&limit=2")).json()

    assert page["total_rows"] == 4
    assert page["columns"] == ["produto", "categoria", "preco", "quantidade", "data"]
    assert page["rows"] == [
        ["Pão", "padaria", 2.25, 10.0, "2026-01-05T00:00:00"],
        ["Leite", "bebida", 5.0, None, "2026-01-06T00:00:00"],
    ]
    too_big = await api.get(f"/api/v1/datasets/{dataset['id']}/preview?limit=1000")
    assert too_big.status_code == 422


async def test_lists_and_overview(api: httpx.AsyncClient) -> None:
    await register(api)
    project_id = await new_project(api)
    dataset = await upload_ready(api, project_id)
    await new_project(api, "Outro")

    by_project = (await api.get(f"/api/v1/projects/{project_id}/datasets")).json()
    everything = (await api.get("/api/v1/datasets")).json()
    overview = (await api.get("/api/v1/overview")).json()

    assert [d["id"] for d in by_project] == [dataset["id"]]
    assert [d["id"] for d in everything] == [dataset["id"]]
    assert overview["project_count"] == 2
    assert overview["dataset_count"] == 1
    assert overview["ready_dataset_count"] == 1
    assert overview["recent_datasets"][0]["original_filename"] == "vendas.csv"


@pytest.mark.parametrize(
    ("filename", "content", "status", "code"),
    [
        ("notas.txt", b"a,b\n1,2\n", 415, "unsupported_file_type"),
        ("vazio.csv", b"", 422, "invalid_file"),
        ("falso.xlsx", b"isto nao e excel", 422, "invalid_file"),
        ("binario.csv", b"\x00\x01\x02", 422, "invalid_file"),
    ],
)
async def test_rejects_invalid_uploads(
    api: httpx.AsyncClient, filename: str, content: bytes, status: int, code: str
) -> None:
    await register(api)
    response = await upload(api, await new_project(api), filename, content)
    assert response.status_code == status
    assert response.json()["error"]["code"] == code


async def test_rejects_files_over_the_size_limit(api: httpx.AsyncClient, app: FastAPI) -> None:
    app.state.settings = app.state.settings.model_copy(update={"upload_max_bytes": 1024})
    await register(api)
    response = await upload(api, await new_project(api), "grande.csv", b"x\n" + b"1\n" * 2000)
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"


async def test_unreadable_content_ends_as_failed(api: httpx.AsyncClient) -> None:
    await register(api)
    response = await upload(api, await new_project(api), "cabecalho.csv", b"x,y\n")

    detail = (await api.get(f"/api/v1/datasets/{response.json()['id']}")).json()

    assert detail["status"] == "failed"
    assert detail["error_message"] == "The file has no data rows."
    assert detail["profile"] is None


async def test_other_users_datasets_are_invisible(api: httpx.AsyncClient) -> None:
    await register(api, email="ana@example.com")
    project_id = await new_project(api)
    dataset = await upload_ready(api, project_id)

    api.cookies.clear()
    await register(api, email="bruno@example.com", name="Bruno")

    url = f"/api/v1/datasets/{dataset['id']}"
    assert (await api.get(url)).status_code == 404
    assert (await api.get(f"{url}/preview")).status_code == 404
    assert (await api.delete(url, headers=csrf_headers(api))).status_code == 404
    assert (await api.get(f"/api/v1/projects/{project_id}/datasets")).status_code == 404
    assert (await upload(api, project_id, "x.csv", b"a\n1\n")).status_code == 404
    assert (await api.get("/api/v1/datasets")).json() == []


async def test_deleting_dataset_or_project_hides_it(api: httpx.AsyncClient) -> None:
    await register(api)
    project_id = await new_project(api)
    first = await upload_ready(api, project_id)
    second = await upload_ready(api, project_id)

    await api.delete(f"/api/v1/datasets/{first['id']}", headers=csrf_headers(api))
    assert (await api.get(f"/api/v1/datasets/{first['id']}")).status_code == 404

    await api.delete(f"/api/v1/projects/{project_id}", headers=csrf_headers(api))
    assert (await api.get(f"/api/v1/datasets/{second['id']}")).status_code == 404
    assert (await api.get("/api/v1/overview")).json()["dataset_count"] == 0


async def test_interrupted_processing_is_marked_failed(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    await register(api)
    dataset = await upload_ready(api, await new_project(api))
    factory = app.state.session_factory
    async with factory() as db:
        row = await db.get(Dataset, dataset["id"])
        assert row is not None
        row.status = "processing"  # simula um desligamento no meio
        await db.commit()

    assert await fail_interrupted(factory) == 1

    detail = (await api.get(f"/api/v1/datasets/{dataset['id']}")).json()
    assert detail["status"] == "failed"
    assert detail["error_message"] == INTERRUPTED
