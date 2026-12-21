"""Relatórios: lista, PDF e CSV com escopo do dono."""

from __future__ import annotations

import csv
import io

import httpx
import pytest

from tests.integration.helpers import register
from tests.integration.test_analyses_api import detail, ready_dataset, start


async def completed_analysis(api: httpx.AsyncClient) -> str:
    dataset_id = await ready_dataset(api)
    analysis_id: str = (await start(api, dataset_id)).json()["id"]
    assert (await detail(api, analysis_id))["status"] == "completed"
    return analysis_id


@pytest.mark.asyncio
async def test_reports_list_only_completed_analyses_with_report(api: httpx.AsyncClient) -> None:
    await register(api)
    analysis_id = await completed_analysis(api)
    response = await api.get("/api/v1/reports")
    assert response.status_code == 200
    assert [item["id"] for item in response.json()] == [analysis_id]
    assert (await api.get("/api/v1/reports", params={"limit": 0})).status_code == 422


@pytest.mark.asyncio
async def test_pdf_download(api: httpx.AsyncClient) -> None:
    pytest.importorskip("weasyprint", exc_type=OSError)
    await register(api)
    analysis_id = await completed_analysis(api)
    response = await api.get(f"/api/v1/reports/{analysis_id}/download")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["content-disposition"] == (
        'attachment; filename="vendas-csv-exploratory-analysis-report.pdf"'
    )
    assert response.content.startswith(b"%PDF")


@pytest.mark.asyncio
async def test_csv_download_of_one_result_table(api: httpx.AsyncClient) -> None:
    await register(api)
    analysis_id = await completed_analysis(api)
    analysis = await detail(api, analysis_id)
    task = next(t for t in analysis["tasks"] if t["result"] and t["result"]["tables"])
    expected = task["result"]["tables"][0]

    response = await api.get(
        f"/api/v1/reports/{analysis_id}/download",
        params={"format": "csv", "task": task["key"], "table": 0},
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "text/csv; charset=utf-8"
    rows = list(csv.reader(io.StringIO(response.text)))
    assert rows[0] == expected["columns"]
    assert len(rows) == len(expected["rows"]) + 1

    url = f"/api/v1/reports/{analysis_id}/download"
    missing = await api.get(url, params={"format": "csv"})
    assert missing.status_code == 422
    assert missing.json()["error"]["code"] == "table_required"
    out_of_range = await api.get(url, params={"format": "csv", "task": task["key"], "table": 99})
    assert out_of_range.status_code == 404
    assert (await api.get(url, params={"format": "docx"})).status_code == 422


@pytest.mark.asyncio
async def test_reports_are_private(api: httpx.AsyncClient) -> None:
    await register(api, email="ana@example.com")
    analysis_id = await completed_analysis(api)

    api.cookies.clear()
    await register(api, email="bruno@example.com", name="Bruno")
    assert (await api.get("/api/v1/reports")).json() == []
    response = await api.get(
        f"/api/v1/reports/{analysis_id}/download",
        params={"format": "csv", "task": "t1", "table": 0},
    )
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "report_not_found"

    api.cookies.clear()
    assert (await api.get(f"/api/v1/reports/{analysis_id}/download")).status_code == 401
