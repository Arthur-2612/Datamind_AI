"""Authentication endpoints (ADR-0008)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, Response, status

from app.api.deps import (
    ACCESS_COOKIE,
    CSRF_COOKIE,
    REFRESH_COOKIE,
    AuthServiceDep,
    ClientDep,
    CurrentSessionDep,
    CurrentUser,
    RateLimit,
    SettingsDep,
    verify_csrf,
)
from app.core.config import Settings
from app.core.errors import ErrorResponse
from app.core.security import generate_opaque_token
from app.schemas.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    SessionRead,
    UserRead,
)
from app.services.auth import IssuedTokens

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE_PATH_SUFFIX = "/auth"
_ERRORS: dict[int | str, dict[str, Any]] = {
    401: {"model": ErrorResponse},
    403: {"model": ErrorResponse},
    409: {"model": ErrorResponse},
    429: {"model": ErrorResponse},
}


def _seconds_until(moment: datetime) -> int:
    return max(int((moment - datetime.now(UTC)).total_seconds()), 0)


def _set_cookie(
    response: Response,
    settings: Settings,
    *,
    name: str,
    value: str,
    max_age: int,
    path: str,
    httponly: bool,
) -> None:
    response.set_cookie(
        name,
        value,
        max_age=max_age,
        path=path,
        domain=settings.cookie_domain,
        secure=settings.cookie_secure,
        httponly=httponly,
        samesite="lax",
    )


def _refresh_path(settings: Settings) -> str:
    return f"{settings.api_prefix}{REFRESH_COOKIE_PATH_SUFFIX}"


def set_auth_cookies(response: Response, settings: Settings, tokens: IssuedTokens) -> None:
    refresh_max_age = _seconds_until(tokens.refresh_expires_at)
    _set_cookie(
        response,
        settings,
        name=ACCESS_COOKIE,
        value=tokens.access_token,
        max_age=_seconds_until(tokens.access_expires_at),
        path="/",
        httponly=True,
    )
    _set_cookie(
        response,
        settings,
        name=REFRESH_COOKIE,
        value=tokens.refresh_token,
        max_age=refresh_max_age,
        path=_refresh_path(settings),
        httponly=True,
    )
    # Readable by the frontend so it can echo it in the X-CSRF-Token header.
    _set_cookie(
        response,
        settings,
        name=CSRF_COOKIE,
        value=generate_opaque_token(),
        max_age=refresh_max_age,
        path="/",
        httponly=False,
    )


def clear_auth_cookies(response: Response, settings: Settings) -> None:
    for name, path, httponly in (
        (ACCESS_COOKIE, "/", True),
        (REFRESH_COOKIE, _refresh_path(settings), True),
        (CSRF_COOKIE, "/", False),
    ):
        response.delete_cookie(
            name,
            path=path,
            domain=settings.cookie_domain,
            secure=settings.cookie_secure,
            httponly=httponly,
            samesite="lax",
        )


@router.post(
    "/register",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
    responses=_ERRORS,
    dependencies=[Depends(RateLimit("auth-register"))],
)
async def register(
    payload: RegisterRequest,
    response: Response,
    service: AuthServiceDep,
    settings: SettingsDep,
    client: ClientDep,
) -> UserRead:
    result = await service.register(
        name=payload.name,
        email=str(payload.email),
        password=payload.password,
        invite_code=payload.invite_code,
        client=client,
    )
    set_auth_cookies(response, settings, result.tokens)
    return UserRead.model_validate(result.user)


@router.post(
    "/login",
    response_model=UserRead,
    responses=_ERRORS,
    dependencies=[Depends(RateLimit("auth-login"))],
)
async def login(
    payload: LoginRequest,
    response: Response,
    service: AuthServiceDep,
    settings: SettingsDep,
    client: ClientDep,
) -> UserRead:
    result = await service.login(email=str(payload.email), password=payload.password, client=client)
    set_auth_cookies(response, settings, result.tokens)
    return UserRead.model_validate(result.user)


@router.post(
    "/refresh",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=_ERRORS,
    dependencies=[Depends(verify_csrf), Depends(RateLimit("auth-refresh"))],
)
async def refresh(
    request: Request,
    response: Response,
    service: AuthServiceDep,
    settings: SettingsDep,
    client: ClientDep,
) -> None:
    result = await service.refresh(refresh_token=request.cookies.get(REFRESH_COOKIE), client=client)
    set_auth_cookies(response, settings, result.tokens)


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=_ERRORS,
    dependencies=[Depends(verify_csrf)],
)
async def logout(
    response: Response,
    current: CurrentSessionDep,
    service: AuthServiceDep,
    settings: SettingsDep,
    client: ClientDep,
) -> None:
    await service.logout(session_id=current.session.id, client=client)
    clear_auth_cookies(response, settings)


@router.get("/me", response_model=UserRead, responses=_ERRORS)
async def me(user: CurrentUser) -> UserRead:
    return UserRead.model_validate(user)


@router.post(
    "/password/forgot",
    status_code=status.HTTP_202_ACCEPTED,
    responses={**_ERRORS, 503: {"model": ErrorResponse}},
    dependencies=[Depends(RateLimit("auth-forgot"))],
)
async def forgot_password(
    payload: ForgotPasswordRequest, service: AuthServiceDep, client: ClientDep
) -> None:
    await service.request_password_reset(email=str(payload.email), client=client)


@router.post(
    "/password/reset",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=_ERRORS,
    dependencies=[Depends(RateLimit("auth-reset"))],
)
async def reset_password(
    payload: ResetPasswordRequest, service: AuthServiceDep, client: ClientDep
) -> None:
    await service.reset_password(token=payload.token, new_password=payload.password, client=client)


@router.get("/sessions", response_model=list[SessionRead], responses=_ERRORS)
async def list_sessions(current: CurrentSessionDep, service: AuthServiceDep) -> list[SessionRead]:
    sessions = await service.list_sessions(current.user)
    return [
        SessionRead(
            id=item.id,
            user_agent=item.user_agent,
            ip_address=str(item.ip_address) if item.ip_address else None,
            created_at=item.created_at,
            last_used_at=item.last_used_at,
            expires_at=item.expires_at,
            current=item.id == current.session.id,
        )
        for item in sessions
    ]


@router.delete(
    "/sessions/{session_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={**_ERRORS, 404: {"model": ErrorResponse}},
    dependencies=[Depends(verify_csrf)],
)
async def revoke_session(
    session_id: Annotated[uuid.UUID, "Session to revoke"],
    current: CurrentSessionDep,
    service: AuthServiceDep,
    client: ClientDep,
) -> None:
    await service.revoke_session(user=current.user, session_id=session_id, client=client)
