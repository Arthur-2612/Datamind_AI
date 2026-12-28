"""Authentication use cases (ADR-0008).

Refresh tokens rotate on every use. Presenting a token that was already rotated
means it leaked or was replayed, so the whole session family is revoked. A
short grace window distinguishes that from two browser tabs refreshing at once.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import (
    AppError,
    AuthenticationError,
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
    ServiceUnavailableError,
)
from app.core.ids import uuid7
from app.core.logging import get_logger
from app.core.security import (
    PasswordHasher,
    create_access_token,
    generate_opaque_token,
    hash_opaque_token,
    tokens_match,
)
from app.infrastructure.mailer import Mailer, OutgoingEmail
from app.models import PasswordResetToken, User, UserSession
from app.repositories.users import PasswordResetRepository, SessionRepository, UserRepository
from app.services.audit import AuditService

logger = get_logger("app.auth")

REFRESH_REUSE_GRACE = timedelta(seconds=10)
_INVALID_CREDENTIALS = "Invalid email or password."


class WeakPasswordError(AppError):
    status_code = 422
    code = "weak_password"


class InvalidInviteCodeError(PermissionDeniedError):
    code = "invalid_invite_code"
    message = "The invite code is incorrect."


class RefreshInProgressError(AppError):
    status_code = 409
    code = "refresh_in_progress"
    message = "The session was refreshed by another request. Retry with the new credentials."


@dataclass(frozen=True, slots=True)
class ClientInfo:
    ip_address: str | None
    user_agent: str | None


@dataclass(frozen=True, slots=True)
class IssuedTokens:
    access_token: str
    access_expires_at: datetime
    refresh_token: str
    refresh_expires_at: datetime
    session_id: uuid.UUID


@dataclass(frozen=True, slots=True)
class AuthResult:
    user: User
    tokens: IssuedTokens


class AuthService:
    def __init__(
        self,
        session: AsyncSession,
        settings: Settings,
        hasher: PasswordHasher,
        mailer: Mailer | None,
    ) -> None:
        self._db = session
        self._settings = settings
        self._hasher = hasher
        self._mailer = mailer
        self._users = UserRepository(session)
        self._sessions = SessionRepository(session)
        self._resets = PasswordResetRepository(session)
        self._audit = AuditService(session)

    # --- Registration and login -------------------------------------------

    async def register(
        self,
        *,
        name: str,
        email: str,
        password: str,
        client: ClientInfo,
        invite_code: str | None = None,
    ) -> AuthResult:
        # Primeiro o convite: sem ele, ninguém descobre se um email já tem conta.
        self._check_invite(invite_code)
        self._check_password_policy(password, email=email)
        if await self._users.get_by_email(email) is not None:
            raise ConflictError("An account with this email already exists.", code="email_taken")

        user = User(name=name, email=email, password_hash=self._hasher.hash(password))
        self._users.add(user)
        try:
            await self._db.flush()
        except IntegrityError as exc:  # concurrent registration with the same e-mail
            await self._db.rollback()
            raise ConflictError(
                "An account with this email already exists.", code="email_taken"
            ) from exc

        tokens = self._start_session(user, client, family_id=uuid7())
        self._audit.record(
            "auth.register",
            user_id=user.id,
            resource_type="user",
            resource_id=user.id,
            ip_address=client.ip_address,
        )
        await self._db.commit()
        return AuthResult(user=user, tokens=tokens)

    async def login(self, *, email: str, password: str, client: ClientInfo) -> AuthResult:
        user = await self._users.get_by_email(email)
        if user is None:
            self._hasher.verify_dummy(password)
            raise AuthenticationError(_INVALID_CREDENTIALS, code="invalid_credentials")
        if not self._hasher.verify(user.password_hash, password) or not user.is_active:
            self._audit.record("auth.login_failed", user_id=user.id, ip_address=client.ip_address)
            await self._db.commit()
            raise AuthenticationError(_INVALID_CREDENTIALS, code="invalid_credentials")

        if self._hasher.needs_rehash(user.password_hash):
            user.password_hash = self._hasher.hash(password)

        tokens = self._start_session(user, client, family_id=uuid7())
        self._audit.record("auth.login", user_id=user.id, ip_address=client.ip_address)
        await self._db.commit()
        return AuthResult(user=user, tokens=tokens)

    # --- Session lifecycle ------------------------------------------------

    async def refresh(self, *, refresh_token: str | None, client: ClientInfo) -> AuthResult:
        if not refresh_token:
            raise AuthenticationError(code="refresh_token_missing")
        now = _now()
        current = await self._sessions.get_by_token_hash(hash_opaque_token(refresh_token))
        if current is None:
            raise AuthenticationError("The session is no longer valid.", code="invalid_session")

        if current.revoked_at is not None:
            rotated_recently = (
                current.rotated_at is not None and now - current.rotated_at < REFRESH_REUSE_GRACE
            )
            if rotated_recently:
                raise RefreshInProgressError()
            await self._sessions.revoke_family(current.family_id, now)
            self._audit.record(
                "auth.refresh_token_reuse",
                user_id=current.user_id,
                resource_type="session_family",
                resource_id=current.family_id,
                ip_address=client.ip_address,
            )
            await self._db.commit()
            logger.warning("refresh_token_reuse_detected", user_id=str(current.user_id))
            raise AuthenticationError("The session is no longer valid.", code="invalid_session")

        if current.expires_at <= now:
            raise AuthenticationError("The session has expired.", code="session_expired")

        user = await self._users.get(current.user_id)
        if user is None or not user.is_active:
            raise AuthenticationError("The session is no longer valid.", code="invalid_session")

        current.rotated_at = now
        current.revoked_at = now
        tokens = self._start_session(user, client, family_id=current.family_id)
        await self._db.commit()
        return AuthResult(user=user, tokens=tokens)

    async def logout(self, *, session_id: uuid.UUID, client: ClientInfo) -> None:
        user_session = await self._sessions.get(session_id)
        if user_session is not None and user_session.revoked_at is None:
            user_session.revoked_at = _now()
            self._audit.record(
                "auth.logout", user_id=user_session.user_id, ip_address=client.ip_address
            )
            await self._db.commit()

    async def resolve_session(
        self, *, user_id: uuid.UUID, session_id: uuid.UUID
    ) -> tuple[User, UserSession]:
        """Validate that an access token still maps to a live session and active user."""
        user_session = await self._sessions.get(session_id)
        now = _now()
        if (
            user_session is None
            or user_session.user_id != user_id
            or user_session.revoked_at is not None
            or user_session.expires_at <= now
        ):
            raise AuthenticationError("The session is no longer valid.", code="invalid_session")
        user = await self._users.get(user_id)
        if user is None or not user.is_active:
            raise AuthenticationError("The session is no longer valid.", code="invalid_session")
        return user, user_session

    async def list_sessions(self, user: User) -> list[UserSession]:
        return await self._sessions.list_active(user.id, _now())

    async def revoke_session(
        self, *, user: User, session_id: uuid.UUID, client: ClientInfo
    ) -> None:
        target = await self._sessions.get(session_id)
        if target is None or target.user_id != user.id or target.revoked_at is not None:
            raise NotFoundError("Session not found.", code="session_not_found")
        target.revoked_at = _now()
        self._audit.record(
            "auth.session_revoked",
            user_id=user.id,
            resource_type="session",
            resource_id=session_id,
            ip_address=client.ip_address,
        )
        await self._db.commit()

    # --- Passwords --------------------------------------------------------

    async def request_password_reset(self, *, email: str, client: ClientInfo) -> None:
        """Always succeeds from the caller's view to avoid revealing which e-mails exist."""
        if self._mailer is None:
            raise ServiceUnavailableError(
                "Password recovery is not available: no e-mail service is configured.",
                code="password_recovery_unavailable",
            )
        user = await self._users.get_by_email(email)
        if user is None or not user.is_active:
            return
        now = _now()
        await self._resets.invalidate_for_user(user.id, now)
        raw_token = generate_opaque_token()
        self._resets.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hash_opaque_token(raw_token),
                expires_at=now + timedelta(seconds=self._settings.password_reset_ttl_seconds),
            )
        )
        self._audit.record(
            "auth.password_reset_requested", user_id=user.id, ip_address=client.ip_address
        )
        await self._db.commit()

        link = f"{self._settings.frontend_base_url.rstrip('/')}/reset-password?token={raw_token}"
        minutes = self._settings.password_reset_ttl_seconds // 60
        await self._mailer.send(
            OutgoingEmail(
                to=user.email,
                subject="Reset your DataMind AI password",
                body=(
                    f"Hello {user.name},\n\n"
                    f"Use the link below to choose a new password. It expires in {minutes} "
                    f"minutes and can be used once.\n\n{link}\n\n"
                    "If you did not request this, you can ignore this message."
                ),
            )
        )

    async def reset_password(self, *, token: str, new_password: str, client: ClientInfo) -> None:
        now = _now()
        record = await self._resets.get_by_hash(hash_opaque_token(token))
        if record is None or record.used_at is not None or record.expires_at <= now:
            raise AppError(
                "This password reset link is invalid or has expired.",
                code="invalid_reset_token",
            )
        user = await self._users.get(record.user_id)
        if user is None or not user.is_active:
            raise AppError(
                "This password reset link is invalid or has expired.",
                code="invalid_reset_token",
            )
        self._check_password_policy(new_password, email=user.email)
        user.password_hash = self._hasher.hash(new_password)
        record.used_at = now
        await self._sessions.revoke_all_for_user(user.id, now)
        self._audit.record("auth.password_reset", user_id=user.id, ip_address=client.ip_address)
        await self._db.commit()

    async def change_password(
        self,
        *,
        user: User,
        current_session_id: uuid.UUID,
        current_password: str,
        new_password: str,
        client: ClientInfo,
    ) -> None:
        if not self._hasher.verify(user.password_hash, current_password):
            raise AuthenticationError(
                "The current password is incorrect.", code="invalid_credentials"
            )
        self._check_password_policy(new_password, email=user.email)
        user.password_hash = self._hasher.hash(new_password)
        await self._sessions.revoke_all_for_user(user.id, _now(), except_session=current_session_id)
        self._audit.record("auth.password_changed", user_id=user.id, ip_address=client.ip_address)
        await self._db.commit()

    # --- Internals --------------------------------------------------------

    def _start_session(
        self, user: User, client: ClientInfo, *, family_id: uuid.UUID
    ) -> IssuedTokens:
        now = _now()
        refresh_token = generate_opaque_token()
        refresh_expires = now + timedelta(seconds=self._settings.refresh_token_ttl_seconds)
        user_session = UserSession(
            id=uuid7(),
            user_id=user.id,
            family_id=family_id,
            refresh_token_hash=hash_opaque_token(refresh_token),
            user_agent=(client.user_agent or "")[:512] or None,
            ip_address=client.ip_address,
            expires_at=refresh_expires,
            last_used_at=now,
        )
        self._sessions.add(user_session)
        access_token, access_expires = create_access_token(
            self._settings, user_id=user.id, session_id=user_session.id, now=now
        )
        return IssuedTokens(
            access_token=access_token,
            access_expires_at=access_expires,
            refresh_token=refresh_token,
            refresh_expires_at=refresh_expires,
            session_id=user_session.id,
        )

    def _check_invite(self, code: str | None) -> None:
        """Com REGISTRATION_CODE preenchido, só cria conta quem tem o código (ADR-0024)."""
        expected = self._settings.registration_code
        if expected is None:
            return
        # ``strip``: um espaço a mais ao copiar e colar não deve barrar ninguém.
        if not tokens_match((code or "").strip(), expected.get_secret_value().strip()):
            raise InvalidInviteCodeError()

    def _check_password_policy(self, password: str, *, email: str) -> None:
        minimum = self._settings.password_min_length
        if len(password) < minimum:
            raise WeakPasswordError(f"The password must have at least {minimum} characters.")
        if not password.strip():
            raise WeakPasswordError("The password must not be blank.")
        if len(set(password)) < 4:
            raise WeakPasswordError("The password is too repetitive.")
        local_part = email.split("@", 1)[0].casefold()
        if len(local_part) >= 4 and local_part in password.casefold():
            raise WeakPasswordError("The password must not contain your email address.")


def _now() -> datetime:
    return datetime.now(UTC)
