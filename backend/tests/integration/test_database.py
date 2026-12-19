from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from alembic import command
from sqlalchemy import inspect, make_url, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, create_async_engine

from app.models import AuditLog, User, UserSession
from tests.conftest import TEST_DATABASE_URL
from tests.integration.conftest import alembic_config

pytestmark = pytest.mark.integration


def make_user(email: str = "ana@example.com") -> User:
    return User(name="Ana", email=email, password_hash="argon2-hash")


async def test_migrations_create_expected_tables(migrated_engine: AsyncEngine) -> None:
    async with migrated_engine.connect() as conn:
        tables = await conn.run_sync(lambda c: set(inspect(c).get_table_names()))
    assert {"users", "user_sessions", "password_reset_tokens", "audit_logs"} <= tables


async def test_migrations_downgrade_and_upgrade_cleanly() -> None:
    """Full cycle on a throwaway database.

    Dropping and recreating extensions changes type OIDs, which would break
    cached connections used by the other tests if run on the shared database.
    """
    admin_url = make_url(TEST_DATABASE_URL)
    scratch_name = f"{admin_url.database}_migrations"
    admin = create_async_engine(admin_url, isolation_level="AUTOCOMMIT")
    async with admin.connect() as conn:
        await conn.execute(text(f'DROP DATABASE IF EXISTS "{scratch_name}"'))
        await conn.execute(text(f'CREATE DATABASE "{scratch_name}"'))

    scratch_url = admin_url.set(database=scratch_name).render_as_string(hide_password=False)
    engine = create_async_engine(scratch_url)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(lambda c: command.upgrade(alembic_config(c, scratch_url), "head"))
            await conn.run_sync(lambda c: command.downgrade(alembic_config(c, scratch_url), "base"))
            remaining = await conn.run_sync(lambda c: set(inspect(c).get_table_names()))
            assert remaining <= {"alembic_version"}
            await conn.run_sync(lambda c: command.upgrade(alembic_config(c, scratch_url), "head"))
            tables = await conn.run_sync(lambda c: set(inspect(c).get_table_names()))
            assert "users" in tables
    finally:
        await engine.dispose()
        async with admin.connect() as conn:
            await conn.execute(text(f'DROP DATABASE IF EXISTS "{scratch_name}"'))
        await admin.dispose()


async def test_user_defaults_and_uuid7(db_session: AsyncSession) -> None:
    user = make_user()
    db_session.add(user)
    await db_session.flush()
    await db_session.refresh(user)

    assert user.id.version == 7
    assert user.is_active is True
    assert user.preferences == {}
    assert user.created_at.tzinfo is not None


async def test_email_uniqueness_is_case_insensitive(db_session: AsyncSession) -> None:
    db_session.add(make_user("Ana@Example.com"))
    await db_session.flush()

    found = await db_session.scalar(select(User).where(User.email == "ana@example.COM"))
    assert found is not None

    db_session.add(make_user("ANA@example.com"))
    with pytest.raises(IntegrityError, match="uq_users_email"):
        await db_session.flush()


async def test_name_check_constraint(db_session: AsyncSession) -> None:
    db_session.add(User(name="", email="x@example.com", password_hash="h"))
    with pytest.raises(IntegrityError, match="ck_users_name_length"):
        await db_session.flush()


async def test_deleting_user_cascades_sessions_and_keeps_audit(db_session: AsyncSession) -> None:
    user = make_user()
    db_session.add(user)
    await db_session.flush()
    db_session.add_all(
        [
            UserSession(
                user_id=user.id,
                family_id=uuid.uuid4(),
                refresh_token_hash="a" * 64,
                expires_at=datetime.now(UTC) + timedelta(days=1),
            ),
            AuditLog(user_id=user.id, action="auth.login"),
        ]
    )
    await db_session.flush()

    await db_session.execute(text("DELETE FROM users WHERE id = :id"), {"id": user.id})
    sessions = await db_session.scalar(text("SELECT count(*) FROM user_sessions"))
    audit_user = await db_session.scalar(text("SELECT user_id FROM audit_logs"))
    assert sessions == 0
    assert audit_user is None


async def test_readiness_uses_real_database_and_redis(client: httpx.AsyncClient) -> None:
    response = await client.get("/health/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "checks": {"database": "ok", "redis": "ok"}}
