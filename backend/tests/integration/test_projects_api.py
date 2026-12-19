"""Testes da API de projetos usando PostgreSQL de verdade.

Cada teste segue: preparar -> agir -> conferir.
"""

from __future__ import annotations

import httpx

from tests.integration.helpers import csrf_headers, register

URL = "/api/v1/projects"


async def create(
    api: httpx.AsyncClient, name: str, description: str | None = None
) -> httpx.Response:
    return await api.post(
        URL, json={"name": name, "description": description}, headers=csrf_headers(api)
    )


async def test_create_and_list_projects(api: httpx.AsyncClient) -> None:
    await register(api)

    first = await create(api, "  Vendas   2026 ", "Planilhas de vendas")
    await create(api, "Estoque")

    assert first.status_code == 201
    assert first.json()["name"] == "Vendas 2026"  # espaços extras removidos
    listed = (await api.get(URL)).json()
    assert [p["name"] for p in listed] == ["Estoque", "Vendas 2026"]  # mais recente primeiro


async def test_requires_login(api: httpx.AsyncClient) -> None:
    response = await api.get(URL)
    assert response.status_code == 401


async def test_requires_csrf_token_to_create(api: httpx.AsyncClient) -> None:
    await register(api)
    response = await api.post(URL, json={"name": "Sem CSRF"})
    assert response.status_code == 403


async def test_rejects_blank_name(api: httpx.AsyncClient) -> None:
    await register(api)
    response = await create(api, "   ")
    assert response.status_code == 422


async def test_duplicate_name_is_a_conflict(api: httpx.AsyncClient) -> None:
    await register(api)
    await create(api, "Vendas")
    response = await create(api, "Vendas")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "project_name_taken"


async def test_update_name_and_clear_description(api: httpx.AsyncClient) -> None:
    await register(api)
    project = (await create(api, "Vendas", "Antiga")).json()

    response = await api.patch(
        f"{URL}/{project['id']}",
        json={"name": "Vendas 2027", "description": None},
        headers=csrf_headers(api),
    )

    assert response.status_code == 200
    assert response.json()["name"] == "Vendas 2027"
    assert response.json()["description"] is None


async def test_deleted_project_disappears_and_frees_the_name(api: httpx.AsyncClient) -> None:
    await register(api)
    project = (await create(api, "Temporário")).json()

    deleted = await api.delete(f"{URL}/{project['id']}", headers=csrf_headers(api))

    assert deleted.status_code == 204
    assert (await api.get(f"{URL}/{project['id']}")).status_code == 404
    assert (await api.get(URL)).json() == []
    assert (await create(api, "Temporário")).status_code == 201  # nome liberado


async def test_other_users_projects_are_invisible(api: httpx.AsyncClient) -> None:
    await register(api, email="ana@example.com")
    project = (await create(api, "Projeto da Ana")).json()

    # Troca de usuário: novo cliente sem os cookies da Ana.
    api.cookies.clear()
    await register(api, email="bruno@example.com", name="Bruno")

    # Bruno não vê, não altera e não apaga o projeto da Ana: sempre 404.
    project_url = f"{URL}/{project['id']}"
    assert (await api.get(URL)).json() == []
    assert (await api.get(project_url)).status_code == 404
    assert (
        await api.patch(project_url, json={"name": "Invadido"}, headers=csrf_headers(api))
    ).status_code == 404
    assert (await api.delete(project_url, headers=csrf_headers(api))).status_code == 404

    # E o mesmo nome continua livre para o Bruno.
    assert (await create(api, "Projeto da Ana")).status_code == 201
