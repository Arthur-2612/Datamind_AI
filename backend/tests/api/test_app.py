from __future__ import annotations

import httpx
from fastapi import APIRouter, FastAPI
from pydantic import BaseModel, SecretStr

from app.core.config import Settings
from app.core.errors import NotFoundError
from app.main import create_app


class Payload(BaseModel):
    name: str
    size: int


async def test_live_returns_ok(client: httpx.AsyncClient) -> None:
    response = await client.get("/health/live")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


async def test_ready_reports_each_check(app: FastAPI, client: httpx.AsyncClient) -> None:
    async def ok() -> None:
        return None

    async def broken() -> None:
        raise ConnectionError("down")

    app.state.health_checks.update({"database": ok, "redis": broken})
    response = await client.get("/health/ready")
    assert response.status_code == 503
    assert response.json() == {
        "status": "unavailable",
        "checks": {"database": "ok", "redis": "failed"},
    }

    app.state.health_checks["redis"] = ok
    response = await client.get("/health/ready")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


async def test_request_id_is_generated_and_echoed(client: httpx.AsyncClient) -> None:
    generated = await client.get("/health/live")
    assert len(generated.headers["x-request-id"]) == 32

    echoed = await client.get("/health/live", headers={"x-request-id": "client-req-001"})
    assert echoed.headers["x-request-id"] == "client-req-001"

    rejected = await client.get("/health/live", headers={"x-request-id": "bad id\n"})
    assert rejected.headers["x-request-id"] != "bad id\n"


async def test_security_headers_present(client: httpx.AsyncClient) -> None:
    response = await client.get("/health/live")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert "strict-transport-security" not in response.headers


async def test_unknown_route_uses_error_format(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/does-not-exist", headers={"x-request-id": "req-00000001"})
    assert response.status_code == 404
    assert response.json() == {
        "error": {
            "code": "not_found",
            "message": "Not Found",
            "details": {},
            "request_id": "req-00000001",
        }
    }


async def test_app_error_and_validation_error_format(
    app: FastAPI, client: httpx.AsyncClient
) -> None:
    router = APIRouter()

    @router.get("/boom")
    async def boom() -> None:
        raise NotFoundError("Dataset not found.", code="dataset_not_found", details={"id": "x"})

    @router.post("/echo")
    async def echo(payload: Payload) -> Payload:
        return payload

    app.include_router(router, prefix="/test")

    boom_response = await client.get("/test/boom")
    assert boom_response.status_code == 404
    assert boom_response.json()["error"]["code"] == "dataset_not_found"
    assert boom_response.json()["error"]["details"] == {"id": "x"}

    invalid = await client.post("/test/echo", json={"name": "a", "size": "big"})
    assert invalid.status_code == 422
    error = invalid.json()["error"]
    assert error["code"] == "validation_error"
    assert error["details"]["fields"][0]["field"] == "size"


async def test_unhandled_error_hides_internal_details(app: FastAPI) -> None:
    router = APIRouter()

    @router.get("/crash")
    async def crash() -> None:
        raise RuntimeError("secret internal detail")

    app.include_router(router, prefix="/test")
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as c:
        response = await c.get("/test/crash")
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert "secret" not in response.text


async def test_capabilities_reflect_settings(client: httpx.AsyncClient) -> None:
    response = await client.get("/api/v1/system/capabilities")
    assert response.status_code == 200
    body = response.json()
    assert body["llm_configured"] is False
    assert body["demo"] is False
    assert body["auth"] == {
        "password_min_length": 10,
        "password_recovery_available": True,
        "invite_code_required": False,
    }
    assert body["upload"]["formats"] == ["csv", "xlsx", "parquet", "json"]


async def test_capabilities_use_the_app_settings_and_mailer(settings: Settings) -> None:
    app = create_app(
        settings.model_copy(
            update={
                "password_min_length": 14,
                "registration_code": SecretStr("convite"),
                "demo_mode": True,
            }
        )
    )
    async with app.router.lifespan_context(app):
        app.state.mailer = None
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as c:
            body = (await c.get("/api/v1/system/capabilities")).json()
    assert body["demo"] is True
    assert body["auth"] == {
        "password_min_length": 14,
        "password_recovery_available": False,
        "invite_code_required": True,
    }
    assert "convite" not in str(body)  # a tela sabe que precisa do código, não qual é


async def test_only_the_site_can_use_an_api_with_an_origin_secret(settings: Settings) -> None:
    secret = "s" * 40
    app = create_app(settings.model_copy(update={"origin_secret": SecretStr(secret)}))
    url = "/api/v1/system/capabilities"
    transport = httpx.ASGITransport(app=app)
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(transport=transport, base_url="http://testserver") as c,
    ):
        for headers in ({}, {"x-origin-secret": "wrong"}, {"x-origin-secret": ""}):
            refused = await c.get(url, headers=headers)
            assert refused.status_code == 403
            assert refused.json()["error"]["code"] == "direct_access_refused"
            assert refused.headers["x-content-type-options"] == "nosniff"
        assert (await c.get("/api/v1/openapi.json")).status_code == 403
        assert (await c.get("/healthy")).status_code == 403

        assert (await c.get(url, headers={"x-origin-secret": secret})).status_code == 200
        assert (await c.get("/health/live")).status_code == 200  # a hospedagem precisa dele


async def test_cors_allows_only_configured_origin(client: httpx.AsyncClient) -> None:
    allowed = await client.options(
        "/api/v1/system/capabilities",
        headers={"origin": "http://localhost:3000", "access-control-request-method": "GET"},
    )
    assert allowed.headers["access-control-allow-origin"] == "http://localhost:3000"

    denied = await client.options(
        "/api/v1/system/capabilities",
        headers={"origin": "http://evil.test", "access-control-request-method": "GET"},
    )
    assert "access-control-allow-origin" not in denied.headers


async def test_openapi_operation_ids_are_readable_and_unique(client: httpx.AsyncClient) -> None:
    schema = (await client.get("/api/v1/openapi.json")).json()
    operation_ids = [
        operation["operationId"] for path in schema["paths"].values() for operation in path.values()
    ]
    assert "auth_login" in operation_ids
    assert "system_capabilities" in operation_ids
    assert len(operation_ids) == len(set(operation_ids))
