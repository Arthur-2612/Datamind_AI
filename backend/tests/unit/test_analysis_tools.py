"""Ferramentas de análise conferidas com contas feitas à mão."""

from __future__ import annotations

from typing import Any

import pandas as pd
import pytest

from app.analysis.results import Table, ToolResult
from app.analysis.tools import TOOLS, Agent, ToolError
from app.services.profiling import profile_dataframe


def run(name: str, frame: pd.DataFrame, **params: Any) -> ToolResult:
    spec = TOOLS[name]
    return spec.run(frame, spec.params(**params))


def facts(result: ToolResult) -> dict[str, Any]:
    return {fact.label: fact.value for fact in result.facts}


def rows(t: Table) -> list[dict[str, Any]]:
    return [dict(zip(t.columns, row, strict=True)) for row in t.rows]


@pytest.fixture
def sales() -> pd.DataFrame:
    return pd.DataFrame(
        {
            "regiao": ["Norte", "Sul", "Norte", "Sul", "Norte", "Norte"],
            "preco": [10.0, 20.0, 30.0, None, 50.0, 10.0],
            "quantidade": [1, 2, 3, 4, 5, 1],
            "data": pd.to_datetime(
                ["2026-01-05", "2026-01-20", "2026-02-01", "2026-02-15", "2026-03-10", "2026-01-05"]
            ),
        }
    )


def test_registry_is_read_only_and_every_tool_has_an_owner() -> None:
    # Todo agente tem pelo menos uma ferramenta (nenhum fica "sem trabalho").
    assert {spec.agent for spec in TOOLS.values()} == set(Agent)
    with pytest.raises(TypeError):
        TOOLS["novo"] = TOOLS["missing_values"]  # type: ignore[index]


def test_missing_values(sales: pd.DataFrame) -> None:
    result = run("missing_values", sales)
    assert facts(result)["Empty cells"] == 1
    assert facts(result)["Rows with at least one empty cell"] == 1
    assert rows(result.tables[0]) == [{"Column": "preco", "Empty cells": 1, "Empty %": 16.67}]


def test_duplicate_rows(sales: pd.DataFrame) -> None:
    # A última linha é cópia da primeira.
    result = run("duplicate_rows", sales)
    assert facts(result)["Repeated rows"] == 1
    assert rows(result.tables[0])[0]["Times"] == 2


def test_type_inconsistencies_finds_numbers_stored_as_text() -> None:
    frame = pd.DataFrame(
        {"preco": ["10", "12,5", "8", "9", "não informado"], "nome": list("abcde")}
    )
    result = run("type_inconsistencies", frame)
    found = rows(result.tables[0])
    assert len(found) == 1
    assert found[0]["Column"] == "preco"
    assert found[0]["Looks like"] == "number"
    assert (found[0]["Valid values"], found[0]["Other values"]) == (4, 1)
    assert "'não informado'" in found[0]["Examples of others"]


def test_descriptive_statistics(sales: pd.DataFrame) -> None:
    result = run("descriptive_statistics", sales, columns=["preco"])
    stats = rows(result.tables[0])[0]
    # preco preenchido: 10, 20, 30, 50, 10 -> média 120 / 5 = 24
    assert stats["Count"] == 5
    assert stats["Mean"] == pytest.approx(24.0)
    assert stats["Median"] == pytest.approx(20.0)
    # desvio amostral: soma dos quadrados dos desvios = 196+16+36+676+196 = 1120; 1120/4 = 280
    assert stats["Std. deviation"] == pytest.approx(280**0.5)
    assert (stats["Minimum"], stats["Maximum"]) == (10.0, 50.0)


def test_correlation_ranks_pairs() -> None:
    frame = pd.DataFrame({"x": [1, 2, 3, 4], "dobro": [2, 4, 6, 8], "aleatorio": [3, 1, 4, 1]})
    result = run("correlation", frame)
    best = rows(result.tables[0])[0]
    assert {best["Column A"], best["Column B"]} == {"x", "dobro"}
    assert best["Correlation"] == pytest.approx(1.0)
    assert facts(result)["Pairs compared"] == 3


def test_correlation_needs_two_numeric_columns() -> None:
    with pytest.raises(ToolError, match="at least two"):
        run("correlation", pd.DataFrame({"x": [1, 2, 3]}))


def test_category_frequencies(sales: pd.DataFrame) -> None:
    result = run("category_frequencies", sales, column="regiao")
    assert rows(result.tables[0]) == [
        {"Value": "Norte", "Rows": 4, "% of filled": 66.67},
        {"Value": "Sul", "Rows": 2, "% of filled": 33.33},
    ]


def test_group_summary(sales: pd.DataFrame) -> None:
    result = run("group_summary", sales, group_by="regiao", value="preco")
    by_group = {r["regiao"]: r for r in rows(result.tables[0])}
    # Norte: 10, 30, 50, 10 -> média 25, soma 100. Sul: 20 (o vazio fica de fora).
    assert by_group["Norte"]["Mean"] == pytest.approx(25.0)
    assert by_group["Norte"]["Sum"] == pytest.approx(100.0)
    assert by_group["Sul"]["Rows"] == 1
    assert facts(result)["Highest mean preco"] == "Norte"


def test_trend_over_time(sales: pd.DataFrame) -> None:
    result = run("trend_over_time", sales, date_column="data", value="quantidade")
    assert rows(result.tables[0]) == [
        {"Period": "2026-01", "Sum of quantidade": 4, "Rows": 3},
        {"Period": "2026-02", "Sum of quantidade": 7, "Rows": 2},
        {"Period": "2026-03", "Sum of quantidade": 5, "Rows": 1},
    ]
    assert facts(result)["Change from first to last period (Sum of quantidade)"] == 1


def test_checks_reject_wrong_columns(sales: pd.DataFrame) -> None:
    profile = profile_dataframe(sales)
    group = TOOLS["group_summary"]
    assert group.check is not None
    bad = group.params(group_by="regiao", value="regiao")
    assert group.check(bad, profile) == "Column 'regiao' is categorical; expected numeric."
    missing = group.params(group_by="cidade", value="preco")
    assert group.check(missing, profile) == "Column 'cidade' does not exist."
    good = group.params(group_by="regiao", value="preco")
    assert group.check(good, profile) is None


def test_unknown_parameters_are_refused() -> None:
    with pytest.raises(ValueError, match="Extra inputs"):
        TOOLS["missing_values"].params(column="x")
