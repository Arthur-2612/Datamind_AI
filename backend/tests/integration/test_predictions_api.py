"""Previsões pela API: formulário, lote em CSV, arquivo adulterado e privacidade."""

from __future__ import annotations

import csv
import io
from pathlib import Path

import httpx
import pytest

from app.core.config import Settings
from tests.integration.helpers import csrf_headers, register
from tests.integration.test_analyses_api import ready_dataset
from tests.integration.test_models_api import PRICES, models, train


async def trained_model(api: httpx.AsyncClient) -> dict[str, object]:
    dataset_id = await ready_dataset(api, PRICES)
    await train(api, dataset_id)
    [model] = await models(api)
    return model


async def predict(
    api: httpx.AsyncClient, model_id: object, values: dict[str, object]
) -> httpx.Response:
    return await api.post(
        f"/api/v1/models/{model_id}/predict", json={"values": values}, headers=csrf_headers(api)
    )


async def predict_file(api: httpx.AsyncClient, model_id: object, content: bytes) -> httpx.Response:
    return await api.post(
        f"/api/v1/models/{model_id}/predict/batch",
        files={"file": ("novos.csv", content, "text/csv")},
        headers=csrf_headers(api),
    )


@pytest.mark.asyncio
async def test_predict_one_record(api: httpx.AsyncClient) -> None:
    await register(api)
    model = await trained_model(api)

    response = await predict(api, model["id"], {"quantidade": 3, "cor": "azul"})
    assert response.status_code == 200
    body = response.json()
    # preco = 10 x quantidade: a regressão linear acerta.
    assert body["prediction"] == pytest.approx(30.0)
    assert body["probabilities"] == []
    assert body["warnings"] == []

    # Categoria nova e coluna a mais: a previsão sai, com avisos.
    response = await predict(api, model["id"], {"quantidade": "4", "cor": "roxo", "id": 1})
    assert response.json()["prediction"] == pytest.approx(40.0)
    assert response.json()["warnings"] == [
        "Ignored columns the model does not use: id.",
        "cor: the model never saw 'roxo' in training, so they count as an unknown category.",
    ]


@pytest.mark.asyncio
async def test_invalid_values_are_listed_before_the_model_is_opened(
    api: httpx.AsyncClient,
) -> None:
    await register(api)
    model = await trained_model(api)

    response = await predict(api, model["id"], {"cor": "azul"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_input"
    assert response.json()["error"]["details"]["problems"] == ["Missing column: quantidade."]

    response = await predict(api, model["id"], {"quantidade": "muitos", "cor": "azul"})
    assert response.json()["error"]["details"]["problems"] == [
        "quantidade: 'muitos' is not a number."
    ]


@pytest.mark.asyncio
async def test_predict_a_csv_file(api: httpx.AsyncClient) -> None:
    await register(api)
    model = await trained_model(api)

    content = b"cor,quantidade,obs\nazul,1,=HYPERLINK()\nverde,2,ok\n,5,\n"
    response = await predict_file(api, model["id"], content)
    assert response.status_code == 200
    body = response.json()
    assert body["rows"] == 3
    assert body["file_name"] == "preco-v1-predictions.csv"
    assert body["warnings"] == ["Ignored columns the model does not use: obs."]
    rows = list(csv.reader(io.StringIO(body["csv"])))
    assert rows[0] == ["cor", "quantidade", "obs", "predicted_preco"]
    assert [float(row[3]) for row in rows[1:]] == pytest.approx([10.0, 20.0, 50.0])
    assert rows[1][2] == "'=HYPERLINK()"  # fórmula neutralizada na volta

    bad = await predict_file(api, model["id"], b"cor,quantidade\nazul,x\n")
    assert bad.status_code == 422
    assert bad.json()["error"]["details"]["problems"] == ["Row 1, quantidade: 'x' is not a number."]


@pytest.mark.asyncio
async def test_batch_limits(api: httpx.AsyncClient, settings: Settings) -> None:
    await register(api)
    model = await trained_model(api)
    too_big = b"cor,quantidade\n" + b"azul,1\n" * (settings.predict_max_bytes // 7 + 1)
    response = await predict_file(api, model["id"], too_big)
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"


@pytest.mark.asyncio
async def test_a_changed_model_file_is_never_opened(
    api: httpx.AsyncClient, settings: Settings
) -> None:
    await register(api)
    model = await trained_model(api)
    stored = Path(settings.storage_root) / f"models/{model['project_id']}/{model['id']}.joblib"
    stored.write_bytes(stored.read_bytes() + b"extra")

    response = await predict(api, model["id"], {"quantidade": 3, "cor": "azul"})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "model_unavailable"


@pytest.mark.asyncio
async def test_predictions_are_private(api: httpx.AsyncClient) -> None:
    await register(api, email="ana@example.com")
    model = await trained_model(api)

    api.cookies.clear()
    await register(api, email="bruno@example.com", name="Bruno")
    response = await predict(api, model["id"], {"quantidade": 3, "cor": "azul"})
    assert response.status_code == 404
    assert (await predict_file(api, model["id"], b"cor,quantidade\nazul,1\n")).status_code == 404

    # Sem o token CSRF, o pedido é recusado antes de tudo.
    response = await api.post(
        f"/api/v1/models/{model['id']}/predict", json={"values": {"quantidade": 1}}
    )
    assert response.status_code == 403
