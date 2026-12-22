"""Relatório: destaques sem LLM e conferência dos números do resumo."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import pytest

from app.analysis.report import build_report, has_link, known_numbers, unsupported_numbers
from app.analysis.results import Fact, Table, ToolResult


@dataclass
class FakeTask:
    title: str
    agent: str
    status: str
    result: dict[str, Any] | None = None
    error_message: str | None = None


RESULT = ToolResult(
    facts=[Fact(label="Rows", value=1234), Fact(label="Strongest correlation", value=-0.8123)],
    tables=[Table(title="t", columns=["Share"], rows=[[0.4567], ["Group 15"]])],
    notes=["Used a random sample of 100,000 of 250,000 rows."],
)


def test_build_report_keeps_facts_and_problems() -> None:
    tasks = [
        FakeTask("Overview", "data_engineer", "completed", RESULT.model_dump(mode="json")),
        FakeTask("Correlation", "data_analyst", "failed", error_message="Not enough columns."),
        FakeTask("Trend", "data_analyst", "skipped"),
        FakeTask("Later", "data_analyst", "cancelled"),
    ]
    report = build_report(tasks)
    assert [h.task for h in report.highlights] == ["Overview"]
    assert report.highlights[0].facts[0] == Fact(label="Rows", value=1234)
    assert report.problems == [
        "Correlation: Not enough columns.",
        "Trend: No reason was recorded.",
    ]


def test_numbers_from_results_are_accepted_when_rounded() -> None:
    known = known_numbers([RESULT])
    text = (
        "The data has 1,234 rows. The strongest correlation is a negative 0.81 "
        "(exactly -0.8123). About 45.7% of the share and 46% overall. "
        "Group 15 stands out; 100,000 of 250,000 rows were sampled."
    )
    assert unsupported_numbers(text, known) == []


def test_invented_numbers_are_found() -> None:
    known = known_numbers([RESULT])
    # 0.82 não é 0,8123 arredondado; 1,240 e 37% não aparecem em lugar nenhum.
    text = "Correlation 0.82, with 1,240 rows and 37% growth."
    assert unsupported_numbers(text, known) == ["0.82", "1,240", "37%"]


def test_small_integers_and_dates_are_not_flagged() -> None:
    known = known_numbers([ToolResult(facts=[Fact(label="First period", value="2026-01")])])
    assert unsupported_numbers("We compared 3 models over 2026-01 and Q3.", known) == []


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Visit https://evil.example for details.", True),
        ("See www.example.com.", True),
        ("Read [this](notes) first.", True),
        ("Sales rose in the North region.", False),
        ("The ratio is 3.5 (see the table).", False),
    ],
)
def test_has_link(text: str, expected: bool) -> None:
    assert has_link(text) is expected
