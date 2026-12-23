"""Shared FastAPI dependencies."""

from __future__ import annotations

import contextlib
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.context import bind_correlation
from app.core.errors import AuthenticationError, PermissionDeniedError, RateLimitedError
from app.core.security import InvalidTokenError, PasswordHasher, decode_access_token, tokens_match
from app.database.session import get_session
from app.i18n import Locale, request_locale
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


# O idioma do pedido (cookie do seletor ou Accept-Language), ADR-0022.
RequestLocale = Annotated[Locale, Depends(request_locale)]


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


def _wait_text(seconds: int) -> str:
    if seconds < 90:
        return f"{max(seconds, 1)} seconds"
    return f"{round(seconds / 60)} minutes"


async def _enforce_limit(request: Request, key: str, *, limit: int, window_seconds: int) -> None:
    """Conta um pedido no Redis e responde 429 quando o limite da janela acaba."""
    limiter: RateLimiter = request.app.state.rate_limiter
    result = await limiter.hit(key, limit=limit, window_seconds=window_seconds)
    if not result.allowed:
        wait = result.retry_after_seconds
        raise RateLimitedError(
            f"Too many requests. Try again in {_wait_text(wait)}.",
            details={"retry_after_seconds": wait},
            headers={"Retry-After": str(wait)},
        )


class RateLimit:
    """Limite por IP, para as rotas de antes do login (entrar, cadastrar...)."""

    def __init__(self, bucket: str, *, window_seconds: int = 60) -> None:
        self.bucket = bucket
        self.window_seconds = window_seconds

    async def __call__(self, request: Request, client: ClientDep, settings: SettingsDep) -> None:
        await _enforce_limit(
            request,
            f"{self.bucket}:{client.ip_address or 'unknown'}",
            limit=settings.rate_limit_auth_per_minute,
            window_seconds=self.window_seconds,
        )


class UserRateLimit:
    """Limite por usuário logado, para as ações caras (upload, análise...).

    ``setting`` é o nome do campo de ``Settings`` com o limite, para que cada
    um possa ser ajustado por variável de ambiente.
    """

    def __init__(self, bucket: str, setting: str, *, window_seconds: int) -> None:
        self.bucket = bucket
        self.setting = setting
        self.window_seconds = window_seconds

    async def __call__(self, request: Request, user: CurrentUser, settings: SettingsDep) -> None:
        await _enforce_limit(
            request,
            f"{self.bucket}:user:{user.id}",
            limit=int(getattr(settings, self.setting)),
            window_seconds=self.window_seconds,
        )


UPLOAD_LIMIT = UserRateLimit("uploads", "rate_limit_uploads_per_hour", window_seconds=3600)
ANALYSIS_LIMIT = UserRateLimit("analyses", "rate_limit_analyses_per_hour", window_seconds=3600)
PREDICTION_LIMIT = UserRateLimit(
    "predictions", "rate_limit_predictions_per_minute", window_seconds=60
)
EXPORT_LIMIT = UserRateLimit("exports", "rate_limit_exports_per_minute", window_seconds=60)


async def api_rate_limit(request: Request, client: ClientDep, settings: SettingsDep) -> None:
    """Limite geral de toda a API, aplicado antes de qualquer rota.

    Quem tem um token de acesso válido conta pelo id do usuário; os demais
    (antes do login, token vencido) contam pelo IP. Ler o token aqui não
    consulta o banco: só confere a assinatura.
    """
    who = f"ip:{client.ip_address or 'unknown'}"
    token = request.cookies.get(ACCESS_COOKIE)
    if token:
        # Token inválido ou vencido: continua contando pelo IP.
        with contextlib.suppress(InvalidTokenError):
            who = f"user:{decode_access_token(settings, token).user_id}"
    await _enforce_limit(
        request, f"api:{who}", limit=settings.rate_limit_api_per_minute, window_seconds=60
    )
