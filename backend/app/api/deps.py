"""Shared FastAPI dependencies."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.context import bind_correlation
from app.core.errors import AuthenticationError, PermissionDeniedError, RateLimitedError
from app.core.security import InvalidTokenError, PasswordHasher, decode_access_token, tokens_match
from app.database.session import get_session
from app.infrastructure.rate_limit import RateLimiter
from app.models import User, UserSession
from app.services.auth import AuthService, ClientInfo

ACCESS_COOKIE = "dm_access"
REFRESH_COOKIE = "dm_refresh"
CSRF_COOKIE = "dm_csrf"
CSRF_HEADER = "x-csrf-token"
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


def get_app_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


SettingsDep = Annotated[Settings, Depends(get_app_settings)]
# scope="function": a sessão fecha assim que a função da rota termina, antes
# de a resposta ser enviada. Assim a conexão volta para o pool e não fica presa
# enquanto uma tarefa em segundo plano (ex.: processar um dataset) roda.
DbSession = Annotated[AsyncSession, Depends(get_session, scope="function")]


def get_client_info(request: Request) -> ClientInfo:
    # Uvicorn resolves X-Forwarded-For only from trusted proxies (--forwarded-allow-ips).
    host = request.client.host if request.client else None
    return ClientInfo(ip_address=host, user_agent=request.headers.get("user-agent"))


ClientDep = Annotated[ClientInfo, Depends(get_client_info)]


def get_auth_service(request: Request, db: DbSession, settings: SettingsDep) -> AuthService:
    hasher: PasswordHasher = request.app.state.password_hasher
    return AuthService(db, settings, hasher, request.app.state.mailer)


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]


def verify_csrf(request: Request) -> None:
    """Double-submit check for state-changing requests made with cookies."""
    if request.method in SAFE_METHODS:
        return
    if not tokens_match(request.cookies.get(CSRF_COOKIE), request.headers.get(CSRF_HEADER)):
        raise PermissionDeniedError("Missing or invalid CSRF token.", code="csrf_failed")


@dataclass(frozen=True, slots=True)
class CurrentSession:
    user: User
    session: UserSession


async def get_current_session(
    request: Request, service: AuthServiceDep, settings: SettingsDep
) -> CurrentSession:
    token = request.cookies.get(ACCESS_COOKIE)
    if not token:
        raise AuthenticationError()
    try:
        claims = decode_access_token(settings, token)
    except InvalidTokenError as exc:
        raise AuthenticationError(
            "The access token is invalid or expired.", code="invalid_token"
        ) from exc
    user, user_session = await service.resolve_session(
        user_id=claims.user_id, session_id=claims.session_id
    )
    bind_correlation(user_id=user.id)
    return CurrentSession(user=user, session=user_session)


CurrentSessionDep = Annotated[CurrentSession, Depends(get_current_session)]


async def get_current_user(current: CurrentSessionDep) -> User:
    return current.user


CurrentUser = Annotated[User, Depends(get_current_user)]


class RateLimit:
    """Dependency limiting requests per client IP for a named bucket."""

    def __init__(self, bucket: str, *, window_seconds: int = 60) -> None:
        self.bucket = bucket
        self.window_seconds = window_seconds

    async def __call__(self, request: Request, client: ClientDep, settings: SettingsDep) -> None:
        limiter: RateLimiter = request.app.state.rate_limiter
        result = await limiter.hit(
            f"{self.bucket}:{client.ip_address or 'unknown'}",
            limit=settings.rate_limit_auth_per_minute,
            window_seconds=self.window_seconds,
        )
        if not result.allowed:
            raise RateLimitedError(headers={"Retry-After": str(result.retry_after_seconds)})
