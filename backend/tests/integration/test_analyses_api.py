"""Análises de ponta a ponta: API, motor, ferramentas e banco de verdade.

Como no upload, a tarefa em segundo plano termina antes de o cliente de teste
devolver a resposta; ao consultar a análise logo depois, ela já rodou.
"""

from __future__ import annotations

import io
import uuid
from typing import Any

import httpx
import pandas as pd
import pytest
from fastapi import FastAPI
from sqlalchemy import select, update

from app.analysis import engine
from app.analysis.plan import ExecutionPlan, PlannedTask
from app.core.config import get_settings
from app.models import Analysis, AnalysisEvent
from tests.fake_llm import FakeLlm
from tests.integration.helpers import csrf_headers, register

SALES_CSV = (
    b"regiao,produto,preco,quantidade,data\n"
    b"Norte,Cafe,10,1,2026-01-05\n"
    b"Sul,Pao,20,2,2026-01-20\n"
    b"Norte,Leite,30,3,2026-02-01\n"
    b"Sul,Bolo,,4,2026-02-15\n"
    b"Norte,Cafe,50,5,2026-03-10\n"
    b"Norte,Cafe,10,1,2026-01-05\n"
)


async def ready_dataset(api: httpx.AsyncClient, content: bytes = SALES_CSV) -> str:
    project = await api.post("/api/v1/projects", json={"name": "Vendas"}, headers=csrf_headers(api))
    upload = await api.post(
        f"/api/v1/projects/{project.json()['id']}/datasets",
        files={"file": ("vendas.csv", content, "text/csv")},
        headers=csrf_headers(api),
    )
    dataset_id: str = upload.json()["id"]
    assert (await api.get(f"/api/v1/datasets/{dataset_id}")).json()["status"] == "ready"
    return dataset_id


async def start(
    api: httpx.AsyncClient, dataset_id: str, analysis_type: str = "exploratory", **extra: Any
) -> httpx.Response:
    return await api.post(
        f"/api/v1/datasets/{dataset_id}/analyses",
        json={"analysis_type": analysis_type, **extra},
        headers=csrf_headers(api),
    )


async def detail(api: httpx.AsyncClient, analysis_id: str) -> dict[str, Any]:
    body: dict[str, Any] = (await api.get(f"/api/v1/analyses/{analysis_id}")).json()
    return body


def task(analysis: dict[str, Any], tool: str) -> dict[str, Any]:
    return next(t for t in analysis["tasks"] if t["tool"] == tool)


async def events(app: FastAPI, analysis_id: str) -> list[tuple[int, str, str | None]]:
    """(sequence, tipo, tarefa) de cada evento gravado, em ordem."""
    async with app.state.session_factory() as db:
        rows = await db.execute(
            select(AnalysisEvent.sequence, AnalysisEvent.event_type, AnalysisEvent.task_key)
            .where(AnalysisEvent.analysis_id == uuid.UUID(analysis_id))
            .order_by(AnalysisEvent.sequence)
        )
        return [(row[0], row[1], row[2]) for row in rows]


def table_rows(result: dict[str, Any], index: int = 0) -> list[dict[str, Any]]:
    t = result["tables"][index]
    return [dict(zip(t["columns"], row, strict=True)) for row in t["rows"]]


async def test_exploratory_analysis_runs_every_task_with_real_numbers(
    api: httpx.AsyncClient,
) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)

    response = await start(api, dataset_id)
    assert response.status_code == 202
    assert response.json()["status"] == "queued"

    analysis = await detail(api, response.json()["id"])
    assert analysis["status"] == "completed"
    assert analysis["planner"] == "template"
    assert analysis["llm_model"] is None
    assert {t["status"] for t in analysis["tasks"]} == {"completed"}
    # Sem LLM não existe texto de interpretação: nada é inventado.
    assert all(t["interpretation"] is None for t in analysis["tasks"])

    # Os números conferem com o pandas lendo o mesmo arquivo.
    expected = pd.read_csv(io.BytesIO(SALES_CSV))
    stats = {r["Column"]: r for r in table_rows(task(analysis, "descriptive_statistics")["result"])}
    assert stats["preco"]["Mean"] == pytest.approx(expected["preco"].mean())
    assert stats["preco"]["Std. deviation"] == pytest.approx(expected["preco"].std())
    duplicates = task(analysis, "duplicate_rows")["result"]
    assert {f["label"]: f["value"] for f in duplicates["facts"]}["Repeated rows"] == 1
    groups = table_rows(task(analysis, "group_summary")["result"])
    assert {g["regiao"]: g["Mean"] for g in groups} == pytest.approx({"Norte": 25.0, "Sul": 20.0})


async def test_data_quality_analysis_and_lists(api: httpx.AsyncClient) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    created = (await start(api, dataset_id, "data_quality")).json()

    analysis = await detail(api, created["id"])
    assert [t["agent"] for t in analysis["tasks"]] == ["data_engineer"] * 4
    assert analysis["dataset_name"] == "vendas.csv"
    assert analysis["project_name"] == "Vendas"

    for url in (f"/api/v1/datasets/{dataset_id}/analyses", "/api/v1/analyses"):
        listed = (await api.get(url)).json()
        assert [a["id"] for a in listed] == [created["id"]]


async def test_statistical_analysis_runs_hypothesis_tests(api: httpx.AsyncClient) -> None:
    # 30 linhas por região: Norte = 1..30 e Sul = 11..40 (mesmo espalhamento).
    lines = ["regiao,plano,preco"]
    lines += [f"Norte,{'pro' if i % 2 else 'basico'},{i}" for i in range(1, 31)]
    lines += [f"Sul,{'pro' if i % 3 else 'basico'},{i + 10}" for i in range(1, 31)]
    await register(api)
    dataset_id = await ready_dataset(api, "\n".join(lines).encode())

    analysis = await detail(api, (await start(api, dataset_id, "statistical")).json()["id"])
    assert analysis["status"] == "completed"
    assert {t["status"] for t in analysis["tasks"]} == {"completed"}
    compare = task(analysis, "compare_groups")
    assert compare["agent"] == "statistician"
    values = {f["label"]: f["value"] for f in compare["result"]["facts"]}
    # Médias 15,5 e 25,5, variância 77,5 em cada grupo: d = -10 / sqrt(77,5)
    assert values["Test"] == "Welch's t-test"
    assert values["Cohen's d"] == pytest.approx(-10 / 77.5**0.5)
    assert task(analysis, "association_test")["status"] == "completed"


async def test_anomaly_analysis_runs_heavy_tools_in_a_child_process(
    api: httpx.AsyncClient,
) -> None:
    # y = 2x em todas as linhas, menos na 31ª: x comum, y muito longe de 2x.
    lines = ["x,y"] + [f"{i},{2 * i}" for i in range(1, 61)]
    lines[31] = "31,500"
    await register(api)
    dataset_id = await ready_dataset(api, "\n".join(lines).encode())

    analysis = await detail(api, (await start(api, dataset_id, "anomaly_detection")).json()["id"])
    assert analysis["status"] == "completed"
    assert {t["status"] for t in analysis["tasks"]} == {"completed"}
    for tool in ("robust_zscore", "isolation_forest", "local_outlier_factor"):
        found = table_rows(task(analysis, tool)["result"])
        assert task(analysis, tool)["agent"] == "anomaly_detector"
        assert found[0]["Row"] == 31, tool
        assert found[0]["Main columns"].startswith("y (z = "), tool


async def test_machine_learning_trains_models_for_the_chosen_target(
    api: httpx.AsyncClient,
) -> None:
    # preco = 10 x quantidade: o modelo deve achar que só "quantidade" importa.
    lines = ["quantidade,cor,preco"] + [
        f"{i % 17},{'azul' if i % 2 else 'verde'},{10 * (i % 17)}" for i in range(60)
    ]
    await register(api)
    dataset_id = await ready_dataset(api, "\n".join(lines).encode())

    response = await start(api, dataset_id, "machine_learning", target_column="preco")
    assert response.status_code == 202
    assert response.json()["target_column"] == "preco"
    analysis = await detail(api, response.json()["id"])
    assert analysis["status"] == "completed"
    models = task(analysis, "train_models")
    assert models["agent"] == "ml_engineer"
    found = {f["label"]: f["value"] for f in models["result"]["facts"]}
    assert found["Problem"] == "regression"
    assert found["Recommended model"] is not None
    assert table_rows(models["result"], 1)[0]["Column"] == "quantidade"


async def test_machine_learning_without_target_looks_for_groups(api: httpx.AsyncClient) -> None:
    # Dois grupos bem separados: perto de (1, 1) e perto de (100, 100).
    lines = ["a,b"] + [f"{1 + i % 3},{1 + i % 2}" for i in range(20)]
    lines += [f"{100 + i % 3},{100 + i % 2}" for i in range(20)]
    await register(api)
    dataset_id = await ready_dataset(api, "\n".join(lines).encode())
    analysis = await detail(api, (await start(api, dataset_id, "machine_learning")).json()["id"])
    assert analysis["status"] == "completed"
    groups = task(analysis, "clustering")
    assert groups["agent"] == "ml_engineer"
    assert {f["label"]: f["value"] for f in groups["result"]["facts"]}["Groups found"] == 2


async def test_invalid_target_is_refused(api: httpx.AsyncClient) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    for target in ("nao_existe", "data"):
        response = await start(api, dataset_id, "machine_learning", target_column=target)
        assert response.status_code == 422, target
        assert response.json()["error"]["code"] == "invalid_target"


async def test_question_without_llm_is_refused(api: httpx.AsyncClient) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    response = await start(api, dataset_id, question="Qual região vende mais?")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "llm_unavailable"


async def test_dataset_must_be_ready(api: httpx.AsyncClient) -> None:
    await register(api)
    project = await api.post("/api/v1/projects", json={"name": "P"}, headers=csrf_headers(api))
    failed = await api.post(
        f"/api/v1/projects/{project.json()['id']}/datasets",
        files={"file": ("vazio.csv", b"a,b\n", "text/csv")},
        headers=csrf_headers(api),
    )
    response = await start(api, failed.json()["id"])
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "dataset_not_ready"


async def test_other_users_analyses_are_invisible(api: httpx.AsyncClient) -> None:
    await register(api, email="ana@example.com")
    dataset_id = await ready_dataset(api)
    analysis_id = (await start(api, dataset_id)).json()["id"]

    api.cookies.clear()
    await register(api, email="bruno@example.com", name="Bruno")
    assert (await api.get(f"/api/v1/analyses/{analysis_id}")).status_code == 404
    cancel = await api.post(f"/api/v1/analyses/{analysis_id}/cancel", headers=csrf_headers(api))
    assert cancel.status_code == 404
    assert (await start(api, dataset_id)).status_code == 404
    assert (await api.get("/api/v1/analyses")).json() == []


async def test_finished_analysis_cannot_be_cancelled(api: httpx.AsyncClient) -> None:
    await register(api)
    analysis_id = (await start(api, await ready_dataset(api))).json()["id"]
    response = await api.post(f"/api/v1/analyses/{analysis_id}/cancel", headers=csrf_headers(api))
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "analysis_finished"


async def test_failed_task_skips_its_dependents_and_keeps_the_rest(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    # Só uma coluna numérica: a correlação falha e quem depende dela é pulado.
    plan = ExecutionPlan(
        tasks=[
            PlannedTask(id="missing", title="Missing values", tool="missing_values"),
            PlannedTask(id="corr", title="Correlation", tool="correlation"),
            PlannedTask(
                id="stats", title="Stats", tool="descriptive_statistics", depends_on=["corr"]
            ),
        ]
    )
    app.state.analysis_llm = FakeLlm(plans=[plan])
    await register(api)
    dataset_id = await ready_dataset(api, b"cidade,valor\nA,1\nB,2\nC,3\n")

    analysis = await detail(api, (await start(api, dataset_id, question="Tudo?")).json()["id"])

    assert analysis["status"] == "completed"
    assert analysis["planner"] == "ai"
    assert task(analysis, "missing_values")["status"] == "completed"
    assert task(analysis, "correlation")["status"] == "failed"
    assert "at least two numeric columns" in task(analysis, "correlation")["error_message"]
    stats = task(analysis, "descriptive_statistics")
    assert stats["status"] == "skipped"
    assert stats["error_message"] == "Skipped because corr did not complete."

    # Os eventos contam a mesma história, em ordem, numerados de 1 em diante.
    assert await events(app, analysis["id"]) == [
        (1, "analysis.planning", None),
        (2, "analysis.planned", None),
        (3, "task.started", "missing"),
        (4, "task.completed", "missing"),
        (5, "task.started", "corr"),
        (6, "task.failed", "corr"),
        (7, "task.skipped", "stats"),
        (8, "analysis.completed", None),
    ]


def _group_plan() -> ExecutionPlan:
    return ExecutionPlan(
        tasks=[
            PlannedTask(
                id="t1",
                title="Preço por região",
                tool="group_summary",
                params={"group_by": "regiao", "value": "preco"},
            )
        ]
    )


async def test_report_without_llm_has_only_highlights(api: httpx.AsyncClient) -> None:
    await register(api)
    analysis = await detail(api, (await start(api, await ready_dataset(api))).json()["id"])
    report = analysis["report"]
    assert report["summary"] is None
    assert report["summary_note"] == engine.NO_LLM_SUMMARY
    titles = [item["task"] for item in report["highlights"]]
    assert titles == [t["title"] for t in analysis["tasks"] if t["status"] == "completed"]
    overview = report["highlights"][0]["facts"]
    assert {"label": "Rows", "value": 6} in overview


async def test_summary_with_an_invented_number_is_asked_again(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    # Norte: preços 10, 30, 50 e 10 -> média 25. O 99.5 não existe nos resultados.
    fake = FakeLlm(
        plans=[_group_plan()],
        summaries=[
            "Norte averages 99.5.",
            "Norte has the highest mean price, 25, among the 2 regions.",
        ],
    )
    app.state.analysis_llm = fake
    await register(api)
    dataset_id = await ready_dataset(api)
    analysis = await detail(api, (await start(api, dataset_id, question="Preço?")).json()["id"])

    report = analysis["report"]
    assert report["summary"] == "Norte has the highest mean price, 25, among the 2 regions."
    assert fake.summary_calls[0] is None
    assert fake.summary_calls[1] is not None
    assert "99.5" in fake.summary_calls[1][0]


async def test_summary_is_dropped_when_numbers_stay_invented(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    fake = FakeLlm(plans=[_group_plan()], summaries=["Sales grew 42.7% last year."])
    app.state.analysis_llm = fake
    await register(api)
    dataset_id = await ready_dataset(api)
    analysis = await detail(api, (await start(api, dataset_id, question="Preço?")).json()["id"])

    report = analysis["report"]
    assert analysis["status"] == "completed"
    assert report["summary"] is None
    assert report["summary_note"] == engine.UNGROUNDED_SUMMARY
    assert len(fake.summary_calls) == 2
    assert report["highlights"][0]["task"] == "Preço por região"


async def test_ai_plan_with_interpretations(api: httpx.AsyncClient, app: FastAPI) -> None:
    plan = ExecutionPlan(
        tasks=[
            PlannedTask(
                id="t1",
                title="Preço por região",
                tool="group_summary",
                params={"group_by": "regiao", "value": "preco"},
            )
        ]
    )
    fake = FakeLlm(plans=[plan], interpretation="  Norte has the highest average price.  ")
    app.state.analysis_llm = fake
    await register(api)
    dataset_id = await ready_dataset(api)

    created = await start(api, dataset_id, question="Qual região tem o maior preço médio?")
    analysis = await detail(api, created.json()["id"])

    assert analysis["question"] == "Qual região tem o maior preço médio?"
    assert analysis["planner"] == "ai"
    assert analysis["llm_model"] == "fake-model"
    assert [t["title"] for t in analysis["tasks"]] == ["Preço por região"]
    assert analysis["tasks"][0]["interpretation"] == "Norte has the highest average price."


async def test_invalid_ai_plan_gets_feedback_then_falls_back_to_template(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    bad = ExecutionPlan(tasks=[PlannedTask(id="t1", title="x", tool="drop_table")])
    fake = FakeLlm(plans=[bad, bad], interpretation=RuntimeError("provider down"))
    app.state.analysis_llm = fake
    await register(api)
    dataset_id = await ready_dataset(api)

    analysis = await detail(api, (await start(api, dataset_id, question="?")).json()["id"])

    # A segunda chamada recebeu os erros da primeira como "feedback".
    assert fake.plan_calls == [None, ["Task t1: tool 'drop_table' does not exist."]]
    assert analysis["planner"] == "template"
    assert analysis["plan_note"] == engine.AI_PLAN_FAILED
    assert analysis["status"] == "completed"
    # O LLM falhou ao explicar, mas os resultados calculados continuam lá.
    assert all(t["interpretation"] is None for t in analysis["tasks"])
    assert all(t["result"] is not None for t in analysis["tasks"])


async def test_cancel_between_tasks(api: httpx.AsyncClient, app: FastAPI) -> None:
    plan = ExecutionPlan(
        tasks=[
            PlannedTask(id="a", title="Missing values", tool="missing_values"),
            PlannedTask(id="b", title="Repeated rows", tool="duplicate_rows"),
        ]
    )
    factory = app.state.session_factory

    async def request_cancel() -> None:
        # Simula o usuário clicando em "Cancel" enquanto a primeira tarefa roda.
        async with factory() as db:
            await db.execute(update(Analysis).values(cancel_requested_at=engine.utcnow()))
            await db.commit()

    app.state.analysis_llm = FakeLlm(plans=[plan], on_interpret=request_cancel)
    await register(api)
    dataset_id = await ready_dataset(api)

    analysis = await detail(api, (await start(api, dataset_id, question="?")).json()["id"])

    assert analysis["status"] == "cancelled"
    assert [t["status"] for t in analysis["tasks"]] == ["completed", "cancelled"]
    assert (await events(app, analysis["id"]))[-1][1] == "analysis.cancelled"


async def test_interrupted_analyses_are_marked_failed(api: httpx.AsyncClient, app: FastAPI) -> None:
    await register(api)
    analysis_id = (await start(api, await ready_dataset(api))).json()["id"]
    factory = app.state.session_factory
    async with factory() as db:
        await db.execute(update(Analysis).values(status="running", finished_at=None))
        await db.commit()

    assert await engine.fail_interrupted(factory) == 1
    analysis = await detail(api, analysis_id)
    assert analysis["status"] == "failed"
    assert analysis["error_message"] == engine.INTERRUPTED
    assert (await events(app, analysis_id))[-1][1] == "analysis.failed"


def sse_ids(body: str) -> list[int]:
    return [int(line[4:]) for line in body.splitlines() if line.startswith("id: ")]


async def test_event_stream_replays_and_closes_when_finished(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    await register(api)
    analysis_id = (await start(api, await ready_dataset(api))).json()["id"]
    total = len(await events(app, analysis_id))

    response = await api.get(f"/api/v1/analyses/{analysis_id}/events")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    assert response.headers["cache-control"] == "no-cache, no-transform"
    assert response.text.startswith("retry: 3000")
    assert sse_ids(response.text) == list(range(1, total + 1))
    assert "event: analysis.completed" in response.text

    # Reconexão: só o que veio depois do último evento recebido.
    resumed = await api.get(
        f"/api/v1/analyses/{analysis_id}/events", headers={"Last-Event-ID": "3"}
    )
    assert sse_ids(resumed.text) == list(range(4, total + 1))


async def test_event_stream_sends_heartbeats_and_stops_at_the_time_limit(
    api: httpx.AsyncClient, app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    await register(api)
    analysis_id = (await start(api, await ready_dataset(api))).json()["id"]
    async with app.state.session_factory() as db:
        await db.execute(update(Analysis).values(status="running"))
        await db.commit()
    settings = get_settings()
    monkeypatch.setattr(settings, "sse_poll_seconds", 0.01)
    monkeypatch.setattr(settings, "sse_heartbeat_seconds", 0.02)
    monkeypatch.setattr(settings, "sse_max_seconds", 0.2)

    response = await api.get(
        f"/api/v1/analyses/{analysis_id}/events", headers={"Last-Event-ID": "999"}
    )
    # Nenhum evento novo: só heartbeats, até o limite de tempo fechar o stream.
    assert sse_ids(response.text) == []
    assert ": heartbeat" in response.text


async def test_event_stream_is_private(api: httpx.AsyncClient) -> None:
    await register(api, email="ana@example.com")
    analysis_id = (await start(api, await ready_dataset(api))).json()["id"]
    api.cookies.clear()
    await register(api, email="bruno@example.com", name="Bruno")
    assert (await api.get(f"/api/v1/analyses/{analysis_id}/events")).status_code == 404


async def test_one_running_analysis_per_dataset(api: httpx.AsyncClient, app: FastAPI) -> None:
    await register(api)
    dataset_id = await ready_dataset(api)
    await start(api, dataset_id)
    async with app.state.session_factory() as db:
        await db.execute(update(Analysis).values(status="running"))
        await db.commit()

    response = await start(api, dataset_id)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "analysis_in_progress"


@pytest.mark.parametrize(
    "interpretation",
    [
        "Norte has an average price of 987.65.",  # número que não está no resultado
        "Norte is highest, see https://evil.example for more.",  # link vindo dos dados
    ],
)
async def test_ungrounded_interpretation_is_dropped(
    api: httpx.AsyncClient, app: FastAPI, interpretation: str
) -> None:
    app.state.analysis_llm = FakeLlm(plans=[_group_plan()], interpretation=interpretation)
    await register(api)
    dataset_id = await ready_dataset(api)

    analysis = await detail(api, (await start(api, dataset_id, question="Preço?")).json()["id"])

    assert analysis["status"] == "completed"
    [step] = analysis["tasks"]
    assert step["status"] == "completed"
    assert step["result"]["tables"]  # o resultado calculado continua lá
    assert step["interpretation"] is None


async def test_summary_with_a_link_gets_feedback(api: httpx.AsyncClient, app: FastAPI) -> None:
    fake = FakeLlm(
        plans=[_group_plan()],
        summaries=["Prices differ by region. Details at www.evil.example", "Prices differ."],
    )
    app.state.analysis_llm = fake
    await register(api)
    dataset_id = await ready_dataset(api)

    analysis = await detail(api, (await start(api, dataset_id, question="Preço?")).json()["id"])

    assert analysis["report"]["summary"] == "Prices differ."
    assert fake.summary_calls[1] == ["Do not include links or web addresses."]
