"""Formato das mensagens SSE e leitura do Last-Event-ID."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime

import pytest

from app.analysis.stream import format_event, parse_last_event_id
from app.models import AnalysisEvent


@pytest.mark.parametrize(
    ("header", "expected"), [(None, 0), ("", 0), ("7", 7), ("-3", 0), ("abc", 0)]
)
def test_parse_last_event_id(header: str | None, expected: int) -> None:
    assert parse_last_event_id(header) == expected


def test_format_event_is_one_sse_message() -> None:
    event = AnalysisEvent(
        analysis_id=uuid.uuid4(),
        sequence=7,
        event_type="task.completed",
        task_key="stats",
        # Texto com quebra de linha vindo do usuário não pode quebrar a mensagem.
        payload={"duration_ms": 12, "message": "line one\nline two"},
        created_at=datetime(2026, 12, 21, tzinfo=UTC),
    )
    text = format_event(event)
    assert text.endswith("\n\n")
    lines = text.strip("\n").split("\n")
    assert lines[:2] == ["id: 7", "event: task.completed"]
    assert len(lines) == 3
    data = json.loads(lines[2].removeprefix("data: "))
    assert data["payload"]["message"] == "line one\nline two"
    assert data["task_key"] == "stats"
