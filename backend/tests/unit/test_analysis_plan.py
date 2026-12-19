"""Planos: validação, ordem de execução e templates."""

from __future__ import annotations

import pandas as pd
import pytest

from app.analysis.plan import (
    AnalysisType,
    ExecutionPlan,
    PlanError,
    PlannedTask,
    execution_order,
    template_plan,
    validate_plan,
)
from app.schemas.dataset import DatasetProfile
from app.services.profiling import profile_dataframe


@pytest.fixture
def profile() -> DatasetProfile:
    frame = pd.DataFrame(
        {
            "regiao": ["Norte", "Sul"] * 30,
            "produto": ["Cafe", "Pao", "Bolo"] * 20,
            "preco": [float(i) for i in range(60)],
            "quantidade": list(range(60)),
            "data": pd.date_range("2026-01-01", periods=60, freq="D"),
        }
    )
    return profile_dataframe(frame)


def plan(*tasks: PlannedTask) -> ExecutionPlan:
    return ExecutionPlan(tasks=list(tasks))


def test_valid_plan_runs_dependencies_first(profile: DatasetProfile) -> None:
    valid = validate_plan(
        plan(
            PlannedTask(id="b", title="Stats", tool="descriptive_statistics", depends_on=["a"]),
            PlannedTask(id="a", title="Missing", tool="missing_values"),
        ),
        profile,
    )
    assert [item.task.id for item in valid] == ["a", "b"]
    assert valid[0].spec.name == "missing_values"


@pytest.mark.parametrize(
    ("task", "problem"),
    [
        (PlannedTask(id="t1", title="x", tool="delete_everything"), "tool 'delete_everything'"),
        (
            PlannedTask(id="t1", title="x", tool="group_summary", params={"group_by": "regiao"}),
            "invalid parameters (value: Field required)",
        ),
        (
            PlannedTask(
                id="t1", title="x", tool="category_frequencies", params={"column": "senha"}
            ),
            "Column 'senha' does not exist.",
        ),
        (
            PlannedTask(id="t1", title="x", tool="missing_values", depends_on=["t9"]),
            "unknown dependency 't9'",
        ),
        (
            PlannedTask(id="t1", title="x", tool="missing_values", depends_on=["t1"]),
            "unknown dependency 't1'",
        ),
    ],
)
def test_invalid_tasks_are_reported(
    profile: DatasetProfile, task: PlannedTask, problem: str
) -> None:
    with pytest.raises(PlanError) as error:
        validate_plan(plan(task), profile)
    assert problem in str(error.value)


def test_cycles_are_rejected() -> None:
    cyclic = plan(
        PlannedTask(id="a", title="A", tool="missing_values", depends_on=["b"]),
        PlannedTask(id="b", title="B", tool="duplicate_rows", depends_on=["a"]),
    )
    with pytest.raises(PlanError, match="cycle"):
        execution_order(cyclic)


def test_plan_size_is_limited() -> None:
    tasks = [PlannedTask(id=f"t{i}", title="x", tool="missing_values") for i in range(13)]
    with pytest.raises(ValueError, match="at most 12"):
        ExecutionPlan(tasks=tasks)


def test_data_quality_template_uses_only_the_data_engineer(profile: DatasetProfile) -> None:
    valid = validate_plan(template_plan(AnalysisType.DATA_QUALITY, profile), profile)
    assert {item.spec.agent.value for item in valid} == {"data_engineer"}


def test_exploratory_template_picks_columns_by_kind(profile: DatasetProfile) -> None:
    exploratory = template_plan(AnalysisType.EXPLORATORY, profile)
    by_id = {task.id: task for task in exploratory.tasks}
    assert by_id["freq1"].params == {"column": "regiao"}
    assert by_id["freq2"].params == {"column": "produto"}
    assert by_id["groups"].params == {"group_by": "regiao", "value": "preco"}
    assert by_id["trend"].params == {"date_column": "data", "value": "preco"}
    assert "corr" in by_id
    # Tudo que o template gera também passa pela validação.
    assert len(validate_plan(exploratory, profile)) == len(exploratory.tasks)
