"""A API no idioma de quem pede (ADR-0022): cookie do seletor ou Accept-Language."""

from __future__ import annotations

import httpx
from fastapi import FastAPI

from app.i18n import LOCALE_COOKIE
from tests.fake_llm import FakeLlm
from tests.integration.helpers import csrf_headers, register
from tests.integration.test_analyses_api import _group_plan, detail, ready_dataset, start


async def test_results_are_translated_on_read_and_data_stays(api: httpx.AsyncClient) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    analysis_id = (await start(api, dataset_id, "data_quality")).json()["id"]

    english = await detail(api, analysis_id)
    api.cookies.set(LOCALE_COOKIE, "pt")
    portuguese = await detail(api, analysis_id)

    assert english["language"] == "en"
    overview = next(t for t in portuguese["tasks"] if t["tool"] == "column_overview")
    assert overview["title"] == "Visão geral das colunas"
    assert {"label": "Linhas", "value": 6} in overview["result"]["facts"]
    # Os nomes das colunas do dataset são dados: continuam iguais.
    table = overview["result"]["tables"][0]
    assert table["columns"][0] == "Coluna"
    assert [row[0] for row in table["rows"]] == ["regiao", "produto", "preco", "quantidade", "data"]
    # O relatório também vem traduzido, e os números não mudam.
    highlights = portuguese["report"]["highlights"]
    assert highlights[0]["task"] == "Visão geral das colunas"
    assert portuguese["report"]["summary_note"].startswith("Nenhum modelo de linguagem")


async def test_errors_follow_the_browser_language(api: httpx.AsyncClient) -> None:
    await register(api)
    missing = "/api/v1/projects/00000000-0000-0000-0000-000000000000"
    response = await api.get(missing, headers={"Accept-Language": "pt-BR,pt;q=0.9"})
    assert response.status_code == 404
    assert response.json()["error"] == {
        "code": "project_not_found",
        "message": "Projeto não encontrado.",
        "details": {},
        "request_id": response.json()["error"]["request_id"],
    }
    # O cookie do seletor ganha do navegador.
    api.cookies.set(LOCALE_COOKIE, "en")
    response = await api.get(missing, headers={"Accept-Language": "pt-BR"})
    assert response.json()["error"]["message"] == "Project not found."


async def test_the_language_model_writes_in_the_language_of_the_request(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    fake = FakeLlm(plans=[_group_plan()], summaries=["Norte tem a maior média de preço, 25."])
    app.state.analysis_llm = fake
    await register(api)
    dataset_id = await ready_dataset(api)
    api.cookies.set(LOCALE_COOKIE, "pt")
    created = await start(api, dataset_id, question="Qual região vende mais caro?")
    analysis = await detail(api, created.json()["id"])

    assert analysis["language"] == "pt"
    assert set(fake.languages) == {"pt"}
    # O resumo em português passou na conferência dos números.
    assert analysis["report"]["summary"] == "Norte tem a maior média de preço, 25."


async def test_default_conversation_title_is_translated(api: httpx.AsyncClient) -> None:
    await register(api)
    project = await api.post("/api/v1/projects", json={"name": "P"}, headers=csrf_headers(api))
    api.cookies.set(LOCALE_COOKIE, "pt")
    created = await api.post(
        f"/api/v1/projects/{project.json()['id']}/conversations", headers=csrf_headers(api)
    )
    assert created.json()["title"] == "Nova conversa"


async def test_a_portuguese_explanation_with_decimals_passes_the_number_check(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    # "19,15" é 19.15 escrito em português. Sem o idioma, a conferência lia "19"
    # e "15" como dois números que não estão no resultado e descartava a explicação.
    explanation = "Norte tem a maior média de preço, 19,15; Sul fica com 0,45."
    app.state.analysis_llm = FakeLlm(plans=[_group_plan()], interpretation=explanation)
    await register(api)
    csv = (
        b"regiao,produto,preco,quantidade,data\n"
        b"Norte,Cafe,19.15,1,2026-01-05\n"
        b"Sul,Pao,0.45,2,2026-01-20\n"
    )
    dataset_id = await ready_dataset(api, csv)
    api.cookies.set(LOCALE_COOKIE, "pt")

    analysis = await detail(api, (await start(api, dataset_id, question="Preço?")).json()["id"])

    [step] = analysis["tasks"]
    assert step["interpretation"] == explanation
