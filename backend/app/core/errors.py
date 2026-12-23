"""Application errors and the single error response format.

Every error response has the shape::

    {"error": {"code": str, "message": str, "details": dict, "request_id": str | None}}
"""

from __future__ import annotations

from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.context import current_request_id
from app.core.logging import get_logger
from app.i18n import Locale, localize, request_locale

logger = get_logger("app.errors")


class ErrorBody(BaseModel):
    code: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)
    request_id: str | None = None


class ErrorResponse(BaseModel):
    error: ErrorBody


class AppError(Exception):
    """Base class for expected, user-facing errors."""

    status_code: int = HTTPStatus.BAD_REQUEST
    code: str = "bad_request"
    message: str = "The request could not be processed."

    def __init__(
        self,
        message: str | None = None,
        *,
        code: str | None = None,
        details: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        self.message = message or self.message
        self.code = code or self.code
        self.details = details or {}
        self.headers = headers
        super().__init__(self.message)


class NotFoundError(AppError):
    status_code = HTTPStatus.NOT_FOUND
    code = "not_found"
    message = "The requested resource was not found."


class ConflictError(AppError):
    status_code = HTTPStatus.CONFLICT
    code = "conflict"
    message = "The request conflicts with the current state of the resource."


class AuthenticationError(AppError):
    status_code = HTTPStatus.UNAUTHORIZED
    code = "not_authenticated"
    message = "Authentication is required."


class PermissionDeniedError(AppError):
    status_code = HTTPStatus.FORBIDDEN
    code = "permission_denied"
    message = "You do not have permission to perform this action."


class RateLimitedError(AppError):
    status_code = HTTPStatus.TOO_MANY_REQUESTS
    code = "rate_limited"
    message = "Too many requests. Try again later."


class ServiceUnavailableError(AppError):
    status_code = HTTPStatus.SERVICE_UNAVAILABLE
    code = "service_unavailable"
    message = "A required service is unavailable."


def error_payload(code: str, message: str, details: dict[str, Any] | None = None) -> dict[str, Any]:
    body = ErrorBody(
        code=code, message=message, details=details or {}, request_id=current_request_id()
    )
    return ErrorResponse(error=body).model_dump()


def _json(
    status: int, payload: dict[str, Any], headers: dict[str, str] | None = None
) -> JSONResponse:
    return JSONResponse(status_code=status, content=payload, headers=headers)


def _localized_details(details: dict[str, Any], locale: Locale) -> dict[str, Any]:
    """Listas de problemas (previsões, limpeza) também vão no idioma de quem pediu."""
    problems = details.get("problems")
    if not isinstance(problems, list):
        return details
    texts = [localize(p, locale) if isinstance(p, str) else p for p in problems]
    return {**details, "problems": texts}


async def _app_error_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, AppError)
    # As mensagens são escritas em inglês; o catálogo traduz na resposta
    # (ADR-0022). O "code" continua igual em qualquer idioma.
    locale = request_locale(request)
    payload = error_payload(
        exc.code, localize(exc.message, locale), _localized_details(exc.details, locale)
    )
    return _json(exc.status_code, payload, exc.headers)


async def _validation_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    fields = [
        {
            "field": ".".join(str(part) for part in err.get("loc", ()) if part != "body"),
            "message": err.get("msg", "Invalid value"),
            "code": err.get("type", "invalid"),
        }
        for err in exc.errors()
    ]
    message = localize("The request contains invalid data.", request_locale(request))
    payload = error_payload("validation_error", message, {"fields": fields})
    return _json(HTTPStatus.UNPROCESSABLE_ENTITY, payload)


_HTTP_CODES = {
    HTTPStatus.NOT_FOUND: "not_found",
    HTTPStatus.METHOD_NOT_ALLOWED: "method_not_allowed",
    HTTPStatus.UNAUTHORIZED: "not_authenticated",
    HTTPStatus.FORBIDDEN: "permission_denied",
}


async def _http_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StarletteHTTPException)
    code = _HTTP_CODES.get(HTTPStatus(exc.status_code), "http_error")
    message = exc.detail if isinstance(exc.detail, str) else HTTPStatus(exc.status_code).phrase
    headers = dict(exc.headers) if exc.headers else None
    return _json(exc.status_code, error_payload(code, message), headers)


async def _unhandled_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("unhandled_error", error_type=type(exc).__name__)
    message = localize("An unexpected error occurred.", request_locale(request))
    payload = error_payload("internal_error", message)
    return _json(HTTPStatus.INTERNAL_SERVER_ERROR, payload)


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, _app_error_handler)
    app.add_exception_handler(RequestValidationError, _validation_handler)
    app.add_exception_handler(StarletteHTTPException, _http_handler)
    app.add_exception_handler(Exception, _unhandled_handler)
