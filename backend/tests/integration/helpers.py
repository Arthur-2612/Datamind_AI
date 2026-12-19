from __future__ import annotations

import copy
from http.cookiejar import Cookie
from typing import Any

import httpx

PASSWORD = "Tr4cked-Pa55word!"


def csrf_headers(client: httpx.AsyncClient) -> dict[str, str]:
    token = client.cookies.get("dm_csrf")
    assert token, "CSRF cookie was not set"
    return {"x-csrf-token": token}


async def register(
    client: httpx.AsyncClient,
    *,
    email: str = "ana@example.com",
    name: str = "Ana Souza",
    password: str = PASSWORD,
) -> dict[str, Any]:
    response = await client.post(
        "/api/v1/auth/register", json={"name": name, "email": email, "password": password}
    )
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


def replace_cookie(client: httpx.AsyncClient, name: str, value: str) -> None:
    """Overwrite a cookie in the client jar keeping its domain and path."""
    found = False
    for cookie in client.cookies.jar:
        if cookie.name == name:
            cookie.value = value
            found = True
    assert found, f"cookie {name} not present"


def snapshot_cookies(client: httpx.AsyncClient) -> list[Cookie]:
    return [copy.copy(cookie) for cookie in client.cookies.jar]


def restore_cookies(client: httpx.AsyncClient, cookies: list[Cookie]) -> None:
    client.cookies.clear()
    for cookie in cookies:
        client.cookies.jar.set_cookie(copy.copy(cookie))
