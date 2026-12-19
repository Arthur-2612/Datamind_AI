from __future__ import annotations

import os
from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI

from app.core.config import Environment, Settings
from app.main import create_app

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+asyncpg://datamind:datamind@localhost:5432/datamind_test",
)
TEST_REDIS_URL = os.environ.get("TEST_REDIS_URL", "redis://localhost:6379/15")


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        storage_root=str(tmp_path / "storage"),
        environment=Environment.TEST,
        log_json=False,
        log_level="WARNING",
        cookie_secure=False,
        cors_origins=["http://localhost:3000"],
        database_url=TEST_DATABASE_URL,
        redis_url=TEST_REDIS_URL,
        # Cheap hashing keeps the suite fast; production parameters are validated separately.
        argon2_time_cost=1,
        argon2_memory_cost_kib=8 * 1024,
        argon2_parallelism=1,
    )


@pytest.fixture
def app(settings: Settings) -> FastAPI:
    return create_app(settings)


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as c:
            yield c
