"""Conversas: cada mensagem inicia uma análise do dataset escolhido."""

from __future__ import annotations

from typing import Any

import httpx
from fastapi import FastAPI
from sqlalchemy import update

from app.analysis.plan import ExecutionPlan, PlannedTask
from app.models import Analysis
from tests.fake_llm import FakeLlm
from tests.integration.helpers import csrf_headers, register
from tests.integration.test_analyses_api import SALES_CSV, detail


async def project_and_dataset(api: httpx.AsyncClient, name: str = "Vendas") -> tuple[str, str]:
    project = await api.post("/api/v1/projects", json={"name": name}, headers=csrf_headers(api))
    upload = await api.post(
        f"/api/v1/projects/{project.json()['id']}/datasets",
        files={"file": ("vendas.csv", SALES_CSV, "text/csv")},
        headers=csrf_headers(api),
    )
    dataset_id: str = upload.json()["id"]
    # O processamento roda antes de a resposta chegar ao cliente de teste.
    assert (await api.get(f"/api/v1/datasets/{dataset_id}")).json()["status"] == "ready"
    return project.json()["id"], dataset_id


async def new_conversation(api: httpx.AsyncClient, project_id: str) -> dict[str, Any]:
    response = await api.post(
        f"/api/v1/projects/{project_id}/conversations", headers=csrf_headers(api)
    )
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


async def send(
    api: httpx.AsyncClient, conversation_id: str, dataset_id: str, content: str, **extra: Any
) -> httpx.Response:
    return await api.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        json={
            "content": content,
            "dataset_id": dataset_id,
            "analysis_type": "exploratory",
            **extra,
        },
        headers=csrf_headers(api),
    )


async def test_a_message_starts_an_analysis(api: httpx.AsyncClient) -> None:
    await register(api)
    project_id, dataset_id = await project_and_dataset(api)
    assert (await api.get(f"/api/v1/projects/{project_id}/conversations")).json() == []
    conversation = await new_conversation(api, project_id)
    assert conversation["title"] == "New conversation"
    assert conversation["messages"] == []

    response = await send(api, conversation["id"], dataset_id, "  Which region sells more?  ")
    assert response.status_code == 201
    message = response.json()
    assert message["content"] == "Which region sells more?"
    assert message["dataset_id"] == dataset_id

    analysis = await detail(api, message["analysis_id"])
    assert analysis["status"] == "completed"
    # Sem LLM, a pergunta não tem quem leia: vale o plano fixo do tipo.
    assert analysis["question"] is None
    assert analysis["planner"] == "template"

    loaded = (await api.get(f"/api/v1/conversations/{conversation['id']}")).json()
    assert loaded["title"] == "Which region sells more?"
    assert [m["id"] for m in loaded["messages"]] == [message["id"]]
    listed = (await api.get(f"/api/v1/projects/{project_id}/conversations")).json()
    assert [c["id"] for c in listed] == [conversation["id"]]


async def test_with_a_language_model_the_message_is_the_question(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    plan = ExecutionPlan(tasks=[PlannedTask(id="t1", title="Rows", tool="column_overview")])
    app.state.analysis_llm = FakeLlm(plans=[plan])
    await register(api)
    project_id, dataset_id = await project_and_dataset(api)
    conversation = await new_conversation(api, project_id)

    message = (await send(api, conversation["id"], dataset_id, "How many rows?")).json()

    analysis = await detail(api, message["analysis_id"])
    assert analysis["question"] == "How many rows?"
    assert analysis["planner"] == "ai"


async def test_long_first_message_makes_a_short_title(api: httpx.AsyncClient) -> None:
    await register(api)
    project_id, dataset_id = await project_and_dataset(api)
    conversation = await new_conversation(api, project_id)
    await send(api, conversation["id"], dataset_id, "word " * 40)
    title = (await api.get(f"/api/v1/conversations/{conversation['id']}")).json()["title"]
    assert title.endswith("…")
    assert len(title) <= 81


async def test_message_is_not_saved_when_the_analysis_cannot_start(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    await register(api)
    project_id, dataset_id = await project_and_dataset(api)
    conversation = await new_conversation(api, project_id)
    await send(api, conversation["id"], dataset_id, "first")
    async with app.state.session_factory() as db:
        await db.execute(update(Analysis).values(status="running"))
        await db.commit()

    response = await send(api, conversation["id"], dataset_id, "second")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "analysis_in_progress"
    loaded = (await api.get(f"/api/v1/conversations/{conversation['id']}")).json()
    assert [m["content"] for m in loaded["messages"]] == ["first"]

    blank = await send(api, conversation["id"], dataset_id, "   ")
    assert blank.status_code == 422


async def test_dataset_must_belong_to_the_conversation_project(api: httpx.AsyncClient) -> None:
    await register(api)
    project_id, _ = await project_and_dataset(api)
    _, other_dataset = await project_and_dataset(api, "Outro")
    conversation = await new_conversation(api, project_id)
    response = await send(api, conversation["id"], other_dataset, "hi")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "dataset_not_found"


async def test_conversations_are_private(api: httpx.AsyncClient) -> None:
    await register(api, email="ana@example.com")
    project_id, _ = await project_and_dataset(api)
    conversation = await new_conversation(api, project_id)

    api.cookies.clear()
    await register(api, email="bruno@example.com", name="Bruno")
    _, own_dataset = await project_and_dataset(api)
    assert (await api.get(f"/api/v1/conversations/{conversation['id']}")).status_code == 404
    assert (await api.get(f"/api/v1/projects/{project_id}/conversations")).status_code == 404
    created = await api.post(
        f"/api/v1/projects/{project_id}/conversations", headers=csrf_headers(api)
    )
    assert created.status_code == 404
    assert (await send(api, conversation["id"], own_dataset, "hi")).status_code == 404
