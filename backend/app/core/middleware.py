"""Pure ASGI middleware.

Implemented without ``BaseHTTPMiddleware`` so streaming responses (SSE) are not
buffered.
"""

from __future__ import annotations

import re
import time
import uuid
from typing import ClassVar

from starlette.datastructures import MutableHeaders
from starlette.requests import HTTPConnection
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.context import bind_correlation, clear_correlation
from app.core.errors import error_payload
from app.core.logging import get_logger
from app.core.security import tokens_match
from app.i18n import localize, request_locale

REQUEST_ID_HEADER = "x-request-id"
ORIGIN_SECRET_HEADER = "x-origin-secret"  # noqa: S105 - nome do cabeçalho, não o segredo
_VALID_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")

logger = get_logger("app.http")


class RequestContextMiddleware:
    """Assigns a request id, binds it to the log context and logs each request."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        incoming = _header(scope, REQUEST_ID_HEADER)
        request_id = (
            incoming if incoming and _VALID_REQUEST_ID.match(incoming) else uuid.uuid4().hex
        )
        clear_correlation()
        bind_correlation(request_id=request_id)
        scope.setdefault("state", {})["request_id"] = request_id

        started = time.perf_counter()
        status_code = 500

        async def send_wrapper(message: Message) -> None:
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
                MutableHeaders(scope=message)[REQUEST_ID_HEADER] = request_id
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        finally:
            duration_ms = round((time.perf_counter() - started) * 1000, 2)
            path = scope.get("path", "")
            if not path.startswith("/health"):
                logger.info(
                    "http_request",
                    method=scope.get("method"),
                    path=path,
                    status_code=status_code,
                    duration_ms=duration_ms,
                )
            clear_correlation()


class SecurityHeadersMiddleware:
    """Adds conservative security headers to every HTTP response."""

    _HEADERS: ClassVar[dict[str, str]] = {
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
        "referrer-policy": "strict-origin-when-cross-origin",
        "permissions-policy": "camera=(), microphone=(), geolocation=()",
        "cross-origin-opener-policy": "same-origin",
    }

    def __init__(self, app: ASGIApp, *, hsts: bool = False) -> None:
        self.app = app
        self.hsts = hsts

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_wrapper(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                for name, value in self._HEADERS.items():
                    headers.setdefault(name, value)
                if self.hsts:
                    headers.setdefault(
                        "strict-transport-security", "max-age=63072000; includeSubDomains"
                    )
            await send(message)

        await self.app(scope, receive, send_wrapper)


class OriginSecretMiddleware:
    """Recusa pedidos que não vieram do frontend (ADR-0024).

    No Docker a API fica numa rede interna e isto não é usado. Numa hospedagem
    em que ela tem endereço público, o frontend envia um segredo em cada pedido;
    sem isso, qualquer um falaria direto com a API e inventaria o próprio IP para
    escapar dos limites de tentativas. ``/health`` continua aberto, porque é por
    ele que a hospedagem sabe se a API está viva.
    """

    def __init__(self, app: ASGIApp, *, secret: str) -> None:
        self.app = app
        self.secret = secret

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope["path"].startswith("/health/")
            or tokens_match(_header(scope, ORIGIN_SECRET_HEADER), self.secret)
        ):
            await self.app(scope, receive, send)
            return
        message = localize(
            "This address only answers to the DataMind site.",
            request_locale(HTTPConnection(scope)),
        )
        response = JSONResponse(error_payload("direct_access_refused", message), status_code=403)
        await response(scope, receive, send)


def _header(scope: Scope, name: str) -> str | None:
    target = name.encode("latin-1")
    for key, value in scope.get("headers", []):
        if key.lower() == target:
            decoded: str = value.decode("latin-1")
            return decoded
    return None
