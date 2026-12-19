"""Correlation identifiers propagated through logs via context variables."""

from __future__ import annotations

from contextvars import ContextVar
from typing import Any

import structlog

_CORRELATION_KEYS = ("request_id", "user_id", "project_id", "analysis_id", "agent_execution_id")

request_id_var: ContextVar[str | None] = ContextVar("request_id", default=None)


def bind_correlation(**values: Any) -> None:
    """Bind correlation ids (only known keys) to the current logging context."""
    unknown = set(values) - set(_CORRELATION_KEYS)
    if unknown:
        raise ValueError(f"Unknown correlation keys: {sorted(unknown)}")
    clean = {key: str(value) for key, value in values.items() if value is not None}
    if "request_id" in clean:
        request_id_var.set(clean["request_id"])
    structlog.contextvars.bind_contextvars(**clean)


def clear_correlation() -> None:
    request_id_var.set(None)
    structlog.contextvars.clear_contextvars()


def current_request_id() -> str | None:
    return request_id_var.get()
