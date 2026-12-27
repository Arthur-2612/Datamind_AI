from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from pydantic import SecretStr
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncConnection

from app.models import AuditLog, UserSession
from tests.integration.conftest import RecordingMailer
from tests.integration.helpers import (
    PASSWORD,
    csrf_headers,
    register,
    replace_cookie,
    restore_cookies,
    snapshot_cookies,
)

pytestmark = pytest.mark.integration


async def _count(connection: AsyncConnection, statement: Any) -> int:
    return int((await connection.execute(statement)).scalar_one())


async def test_register_sets_cookies_and_returns_user(api: httpx.AsyncClient) -> None:
    user = await register(api, email="Ana@Example.com")
    assert user["email"] == "Ana@example.com"  # domain normalized, local part kept
    assert user["name"] == "Ana Souza"
    assert "password" not in str(user).lower()
    assert {"dm_access", "dm_refresh", "dm_csrf"} <= set(api.cookies.keys())

    me = await api.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["id"] == user["id"]


async def test_register_cookie_flags(api: httpx.AsyncClient) -> None:
    response = await api.post(
        "/api/v1/auth/register",
        json={"name": "Ana", "email": "flags@example.com", "password": PASSWORD},
    )
    cookies = {c.split("=", 1)[0]: c for c in response.headers.get_list("set-cookie")}
    assert "HttpOnly" in cookies["dm_access"]
    assert "HttpOnly" in cookies["dm_refresh"]
    assert "Path=/api/v1/auth" in cookies["dm_refresh"]
    assert "HttpOnly" not in cookies["dm_csrf"]
    assert all("SameSite=lax" in c for c in cookies.values())


async def test_register_rejects_duplicate_email_case_insensitively(
    api: httpx.AsyncClient,
) -> None:
    await register(api, email="dup@example.com")
    api.cookies.clear()
    response = await api.post(
        "/api/v1/auth/register",
        json={"name": "Other", "email": "DUP@example.com", "password": PASSWORD},
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "email_taken"


@pytest.mark.parametrize(
    ("password", "fragment"),
    [("short1!", "at least"), ("aaaaaaaaaaaa", "repetitive"), ("weakuser-123456", "email")],
)
async def test_register_enforces_password_policy(
    api: httpx.AsyncClient, password: str, fragment: str
) -> None:
    response = await api.post(
        "/api/v1/auth/register",
        json={"name": "Weak", "email": "weakuser@example.com", "password": password},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "weak_password"
    assert fragment in response.json()["error"]["message"]


async def test_register_validates_payload(api: httpx.AsyncClient) -> None:
    response = await api.post(
        "/api/v1/auth/register", json={"name": "   ", "email": "not-an-email", "password": PASSWORD}
    )
    assert response.status_code == 422
    fields = {item["field"] for item in response.json()["error"]["details"]["fields"]}
    assert fields == {"name", "email"}


async def test_login_success_and_generic_failure(
    api: httpx.AsyncClient, connection: AsyncConnection
) -> None:
    await register(api, email="login@example.com")
    api.cookies.clear()

    wrong = await api.post(
        "/api/v1/auth/login", json={"email": "login@example.com", "password": "Wrong-password-1"}
    )
    unknown = await api.post(
        "/api/v1/auth/login", json={"email": "nobody@example.com", "password": PASSWORD}
    )
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json()["error"]["message"] == unknown.json()["error"]["message"]

    ok = await api.post(
        "/api/v1/auth/login", json={"email": "LOGIN@example.com", "password": PASSWORD}
    )
    assert ok.status_code == 200
    assert (await api.get("/api/v1/auth/me")).status_code == 200

    actions = (await connection.execute(select(AuditLog.action))).scalars().all()
    assert {"auth.register", "auth.login_failed", "auth.login"} <= set(actions)


async def test_me_requires_authentication(api: httpx.AsyncClient) -> None:
    response = await api.get("/api/v1/auth/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "not_authenticated"

    api.cookies.set("dm_access", "garbage")
    response = await api.get("/api/v1/auth/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "invalid_token"


async def test_refresh_rotates_tokens(api: httpx.AsyncClient, connection: AsyncConnection) -> None:
    await register(api)
    old_refresh = api.cookies.get("dm_refresh")
    old_access = api.cookies.get("dm_access")

    response = await api.post("/api/v1/auth/refresh", headers=csrf_headers(api))
    assert response.status_code == 204
    assert api.cookies.get("dm_refresh") != old_refresh
    assert api.cookies.get("dm_access") != old_access
    assert (await api.get("/api/v1/auth/me")).status_code == 200

    active = await _count(
        connection,
        select(func.count()).select_from(UserSession).where(UserSession.revoked_at.is_(None)),
    )
    assert active == 1


async def test_refresh_requires_csrf(api: httpx.AsyncClient) -> None:
    await register(api)
    missing = await api.post("/api/v1/auth/refresh")
    wrong = await api.post("/api/v1/auth/refresh", headers={"x-csrf-token": "forged"})
    assert missing.status_code == wrong.status_code == 403
    assert missing.json()["error"]["code"] == "csrf_failed"


async def test_refresh_token_reuse_revokes_family(
    api: httpx.AsyncClient, connection: AsyncConnection
) -> None:
    await register(api)
    stolen = api.cookies.get("dm_refresh")
    assert (await api.post("/api/v1/auth/refresh", headers=csrf_headers(api))).status_code == 204

    # Move the rotation outside the grace window, then replay the stolen token.
    await connection.execute(
        update(UserSession)
        .where(UserSession.rotated_at.is_not(None))
        .values(rotated_at=datetime.now(UTC) - timedelta(minutes=5))
    )
    replace_cookie(api, "dm_refresh", stolen or "")
    replay = await api.post("/api/v1/auth/refresh", headers=csrf_headers(api))
    assert replay.status_code == 401

    active = await _count(
        connection,
        select(func.count()).select_from(UserSession).where(UserSession.revoked_at.is_(None)),
    )
    assert active == 0, "the legitimate session must be revoked as well"
    assert (await api.get("/api/v1/auth/me")).status_code == 401


async def test_concurrent_refresh_within_grace_does_not_revoke(
    api: httpx.AsyncClient, connection: AsyncConnection
) -> None:
    await register(api)
    previous = api.cookies.get("dm_refresh")
    assert (await api.post("/api/v1/auth/refresh", headers=csrf_headers(api))).status_code == 204

    replace_cookie(api, "dm_refresh", previous or "")
    second = await api.post("/api/v1/auth/refresh", headers=csrf_headers(api))
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "refresh_in_progress"
    active = await _count(
        connection,
        select(func.count()).select_from(UserSession).where(UserSession.revoked_at.is_(None)),
    )
    assert active == 1


async def test_logout_revokes_session_and_clears_cookies(api: httpx.AsyncClient) -> None:
    await register(api)
    access = api.cookies.get("dm_access")
    response = await api.post("/api/v1/auth/logout", headers=csrf_headers(api))
    assert response.status_code == 204
    assert "dm_access" not in api.cookies

    # The old access token is rejected immediately because its session is revoked.
    api.cookies.set("dm_access", access or "", domain="testserver.local")
    assert (await api.get("/api/v1/auth/me")).status_code == 401


async def test_sessions_list_and_revoke(api: httpx.AsyncClient) -> None:
    await register(api, email="multi@example.com")
    first_cookies = snapshot_cookies(api)
    api.cookies.clear()
    login = await api.post(
        "/api/v1/auth/login",
        json={"email": "multi@example.com", "password": PASSWORD},
        headers={"user-agent": "SecondDevice/1.0"},
    )
    assert login.status_code == 200

    sessions = (await api.get("/api/v1/auth/sessions")).json()
    assert len(sessions) == 2
    current = [s for s in sessions if s["current"]]
    other = [s for s in sessions if not s["current"]]
    assert current[0]["user_agent"] == "SecondDevice/1.0"

    revoke = await api.delete(f"/api/v1/auth/sessions/{other[0]['id']}", headers=csrf_headers(api))
    assert revoke.status_code == 204

    restore_cookies(api, first_cookies)
    assert (await api.get("/api/v1/auth/me")).status_code == 401


async def test_cannot_revoke_another_users_session(api: httpx.AsyncClient) -> None:
    await register(api, email="owner@example.com")
    owner_sessions = (await api.get("/api/v1/auth/sessions")).json()
    api.cookies.clear()

    await register(api, email="intruder@example.com")
    response = await api.delete(
        f"/api/v1/auth/sessions/{owner_sessions[0]['id']}", headers=csrf_headers(api)
    )
    assert response.status_code == 404


async def test_password_reset_flow(api: httpx.AsyncClient, mailer: RecordingMailer) -> None:
    await register(api, email="reset@example.com")
    api.cookies.clear()

    unknown = await api.post("/api/v1/auth/password/forgot", json={"email": "ghost@example.com"})
    assert unknown.status_code == 202
    assert mailer.sent == []

    known = await api.post("/api/v1/auth/password/forgot", json={"email": "reset@example.com"})
    assert known.status_code == 202
    assert len(mailer.sent) == 1
    body = mailer.sent[0].body
    token = body.split("token=", 1)[1].split()[0]

    new_password = "N3w-Strong-Passphrase"
    reset = await api.post(
        "/api/v1/auth/password/reset", json={"token": token, "password": new_password}
    )
    assert reset.status_code == 204

    reused = await api.post(
        "/api/v1/auth/password/reset", json={"token": token, "password": new_password}
    )
    assert reused.status_code == 400
    assert reused.json()["error"]["code"] == "invalid_reset_token"

    old = await api.post(
        "/api/v1/auth/login", json={"email": "reset@example.com", "password": PASSWORD}
    )
    new = await api.post(
        "/api/v1/auth/login", json={"email": "reset@example.com", "password": new_password}
    )
    assert old.status_code == 401
    assert new.status_code == 200


async def test_password_recovery_unavailable_without_mailer(api: httpx.AsyncClient) -> None:
    app = api._transport.app  # type: ignore[attr-defined]
    app.state.mailer = None
    response = await api.post("/api/v1/auth/password/forgot", json={"email": "a@example.com"})
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "password_recovery_unavailable"


async def test_change_password_revokes_other_sessions(api: httpx.AsyncClient) -> None:
    await register(api, email="change@example.com")
    other_device = snapshot_cookies(api)
    api.cookies.clear()
    await api.post("/api/v1/auth/login", json={"email": "change@example.com", "password": PASSWORD})

    wrong = await api.post(
        "/api/v1/users/me/password",
        json={"current_password": "nope-nope-nope", "new_password": "An0ther-Passphrase"},
        headers=csrf_headers(api),
    )
    assert wrong.status_code == 401

    ok = await api.post(
        "/api/v1/users/me/password",
        json={"current_password": PASSWORD, "new_password": "An0ther-Passphrase"},
        headers=csrf_headers(api),
    )
    assert ok.status_code == 204
    assert (await api.get("/api/v1/auth/me")).status_code == 200

    restore_cookies(api, other_device)
    assert (await api.get("/api/v1/auth/me")).status_code == 401


async def test_update_profile(api: httpx.AsyncClient) -> None:
    await register(api)
    no_csrf = await api.patch("/api/v1/users/me", json={"name": "X"})
    assert no_csrf.status_code == 403

    response = await api.patch(
        "/api/v1/users/me",
        json={"name": "  Ana   Maria ", "preferences": {"theme": "light"}},
        headers=csrf_headers(api),
    )
    assert response.status_code == 200
    assert response.json()["name"] == "Ana Maria"
    assert response.json()["preferences"] == {"theme": "light"}


async def test_login_is_rate_limited(api: httpx.AsyncClient) -> None:
    payload = {"email": "rl@example.com", "password": "whatever-123"}
    statuses = [(await api.post("/api/v1/auth/login", json=payload)).status_code for _ in range(11)]
    assert statuses[:10] == [401] * 10
    assert statuses[10] == 429


async def test_registration_needs_the_invite_code_when_one_is_set(
    api: httpx.AsyncClient, app: FastAPI
) -> None:
    app.state.settings = app.state.settings.model_copy(
        update={"registration_code": SecretStr("bem-vindo-2027")}
    )
    account = {"name": "Ana", "email": "ana@example.com", "password": PASSWORD}

    for extra in ({}, {"invite_code": ""}, {"invite_code": "bem-vindo"}):
        refused = await api.post("/api/v1/auth/register", json={**account, **extra})
        assert refused.status_code == 403
        assert refused.json()["error"]["code"] == "invalid_invite_code"
        assert "dm_access" not in api.cookies

    # O espaço vem de um copiar e colar.
    invited = {**account, "invite_code": " bem-vindo-2027 "}
    assert (await api.post("/api/v1/auth/register", json=invited)).status_code == 201

    # Sem o convite, a resposta não conta que o email já tem conta.
    again = await api.post("/api/v1/auth/register", json=account)
    assert again.json()["error"]["code"] == "invalid_invite_code"

    # Quem já tem conta continua entrando, sem convite.
    api.cookies.clear()
    login = {"email": account["email"], "password": PASSWORD}
    assert (await api.post("/api/v1/auth/login", json=login)).status_code == 200
