"""Liveness and readiness endpoints used by Docker health checks."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from typing import Literal

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.core.logging import get_logger

HealthCheck = Callable[[], Awaitable[None]]

router = APIRouter(prefix="/health", tags=["health"])
logger = get_logger("app.health")

CHECK_TIMEOUT_SECONDS = 3.0


class LiveResponse(BaseModel):
    status: Literal["ok"] = "ok"


class ReadyResponse(BaseModel):
    status: Literal["ok", "unavailable"]
    checks: dict[str, Literal["ok", "failed"]]


def get_health_checks(request: Request) -> dict[str, HealthCheck]:
    checks: dict[str, HealthCheck] = request.app.state.health_checks
    return checks


@router.get("/live", response_model=LiveResponse)
async def live() -> LiveResponse:
    return LiveResponse()


@router.get(
    "/ready",
    response_model=ReadyResponse,
    responses={503: {"model": ReadyResponse}},
)
async def ready(request: Request) -> JSONResponse:
    checks = get_health_checks(request)
    results: dict[str, Literal["ok", "failed"]] = {}

    async def run(name: str, check: HealthCheck) -> None:
        try:
            await asyncio.wait_for(check(), timeout=CHECK_TIMEOUT_SECONDS)
        except Exception as exc:  # every failure means "not ready"
            logger.warning("readiness_check_failed", check=name, error_type=type(exc).__name__)
            results[name] = "failed"
        else:
            results[name] = "ok"

    await asyncio.gather(*(run(name, check) for name, check in checks.items()))
    healthy = all(value == "ok" for value in results.values())
    body = ReadyResponse(
        status="ok" if healthy else "unavailable", checks=dict(sorted(results.items()))
    )
    return JSONResponse(status_code=200 if healthy else 503, content=body.model_dump())
