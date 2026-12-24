"""Planos de análise: o que fazer e em que ordem.

Um plano é uma lista de tarefas. Cada tarefa diz qual ferramenta usar, com
quais parâmetros e de quais outras tarefas depende. O plano pode vir de dois
lugares:

- de um **template** (Python puro, sempre igual para o mesmo dataset);
- do **LLM**, quando a pessoa escreve uma pergunta livre e há um modelo
  configurado.

Venha de onde vier, todo plano passa por ``validate_plan`` antes de rodar.
É ali que garantimos que o LLM não inventou ferramenta, coluna ou ciclo.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from typing import Any

from pydantic import BaseModel, Field, ValidationError

from app.analysis.tools import TOOLS, ToolSpec, statistician
from app.analysis.tools.base import Params
from app.schemas.dataset import ColumnKind, DatasetProfile

MAX_TASKS = 12
MAX_CATEGORY_TASKS = 2


class AnalysisType(StrEnum):
    DATA_QUALITY = "data_quality"  # só o Data Engineer
    EXPLORATORY = "exploratory"  # Data Engineer e Data Analyst
    STATISTICAL = "statistical"  # Data Engineer e Statistician
    ANOMALY_DETECTION = "anomaly_detection"  # Data Engineer e Anomaly Detector
    MACHINE_LEARNING = "machine_learning"  # Data Engineer e ML Engineer


class PlannedTask(BaseModel):
    id: str = Field(pattern=r"^[a-z0-9_]{1,32}$", description="Short unique id, e.g. t1.")
    title: str = Field(min_length=1, max_length=120)
    tool: str
    params: dict[str, Any] = Field(default_factory=dict)
    depends_on: list[str] = Field(default_factory=list)


class ExecutionPlan(BaseModel):
    tasks: list[PlannedTask] = Field(min_length=1, max_length=MAX_TASKS)


class PlanError(Exception):
    """O plano não pode ser executado. ``problems`` lista cada motivo."""

    def __init__(self, problems: list[str]) -> None:
        super().__init__("; ".join(problems))
        self.problems = problems


@dataclass(frozen=True)
class ValidTask:
    """Uma tarefa já conferida, pronta para executar."""

    task: PlannedTask
    spec: ToolSpec
    params: Params


# --- Validação ---------------------------------------------------------------------


def validate_plan(plan: ExecutionPlan, profile: DatasetProfile) -> list[ValidTask]:
    """Confere o plano inteiro e devolve as tarefas na ordem de execução."""
    problems: list[str] = []
    ids = [task.id for task in plan.tasks]
    if len(set(ids)) != len(ids):
        problems.append("Task ids must be unique.")

    valid: dict[str, ValidTask] = {}
    for task in plan.tasks:
        spec = TOOLS.get(task.tool)
        if spec is None:
            problems.append(f"Task {task.id}: tool '{task.tool}' does not exist.")
            continue
        try:
            params = spec.params(**task.params)
        except ValidationError as exc:
            problems.append(f"Task {task.id}: invalid parameters ({_first_error(exc)}).")
            continue
        if spec.check and (error := spec.check(params, profile)):
            problems.append(f"Task {task.id}: {error}")
            continue
        for dependency in task.depends_on:
            if dependency == task.id or dependency not in ids:
                problems.append(f"Task {task.id}: unknown dependency '{dependency}'.")
        valid[task.id] = ValidTask(task=task, spec=spec, params=params)

    if problems:
        raise PlanError(problems)
    return [valid[task_id] for task_id in execution_order(plan)]


def _first_error(exc: ValidationError) -> str:
    error = exc.errors()[0]
    where = ".".join(str(part) for part in error["loc"]) or "params"
    return f"{where}: {error['msg']}"


def execution_order(plan: ExecutionPlan) -> list[str]:
    """Ordena as tarefas para cada uma vir depois das suas dependências.

    É a "ordenação topológica": repetidamente pegamos as tarefas cujas
    dependências já foram colocadas na fila. Se sobrar tarefa sem poder entrar,
    existe um ciclo (A depende de B, que depende de A) e o plano é inválido.
    """
    pending = {task.id: set(task.depends_on) for task in plan.tasks}
    order: list[str] = []
    while pending:
        ready = [task_id for task_id, deps in pending.items() if deps <= set(order)]
        if not ready:
            raise PlanError(
                [f"Tasks {', '.join(sorted(pending))} depend on each other in a cycle."]
            )
        for task_id in ready:  # mantém a ordem em que o plano listou as tarefas
            order.append(task_id)
            del pending[task_id]
    return order


# --- Templates ---------------------------------------------------------------------


def _columns(profile: DatasetProfile, *kinds: ColumnKind) -> list[str]:
    return [column.name for column in profile.columns if column.kind in kinds]


def template_plan(
    analysis_type: AnalysisType, profile: DatasetProfile, target: str | None = None
) -> ExecutionPlan:
    """Plano fixo para cada tipo de análise, escolhido pelas colunas do dataset.

    ``target`` é a coluna a prever, usada só no tipo ``machine_learning``.
    """
    tasks = [
        PlannedTask(id="overview", title="Column overview", tool="column_overview"),
        PlannedTask(id="missing", title="Missing values", tool="missing_values"),
        PlannedTask(id="duplicates", title="Repeated rows", tool="duplicate_rows"),
    ]
    if analysis_type is AnalysisType.DATA_QUALITY:
        tasks.append(PlannedTask(id="types", title="Mixed types", tool="type_inconsistencies"))
        return ExecutionPlan(tasks=tasks)
    if analysis_type is AnalysisType.STATISTICAL:
        return ExecutionPlan(tasks=tasks + _statistical_tasks(profile))
    if analysis_type is AnalysisType.ANOMALY_DETECTION:
        return ExecutionPlan(tasks=tasks + _anomaly_tasks(profile))
    if analysis_type is AnalysisType.MACHINE_LEARNING:
        return ExecutionPlan(tasks=tasks + _learning_tasks(profile, target))

    # Exploratória (o tipo padrão).
    return ExecutionPlan(tasks=(tasks + _exploratory_tasks(profile))[:MAX_TASKS])


def _exploratory_tasks(profile: DatasetProfile) -> list[PlannedTask]:
    """Estatísticas, frequências, grupos e tendência, conforme as colunas existentes.

    Todas dependem das checagens de qualidade, que rodam antes.
    """
    tasks: list[PlannedTask] = []
    checked = ["missing", "duplicates"]
    numeric = _columns(profile, ColumnKind.NUMERIC)
    categories = _columns(profile, ColumnKind.CATEGORICAL, ColumnKind.BOOLEAN)
    dates = _columns(profile, ColumnKind.DATETIME)

    if numeric:
        tasks.append(
            PlannedTask(
                id="stats",
                title="Summary statistics",
                tool="descriptive_statistics",
                depends_on=checked,
            )
        )
    if len(numeric) >= 2:
        tasks.append(
            PlannedTask(id="corr", title="Correlation", tool="correlation", depends_on=checked)
        )
    for i, column in enumerate(categories[:MAX_CATEGORY_TASKS], start=1):
        tasks.append(
            PlannedTask(
                id=f"freq{i}",
                title=f"Most common values of {column}",
                tool="category_frequencies",
                params={"column": column},
                depends_on=checked,
            )
        )
    if categories and numeric:
        tasks.append(
            PlannedTask(
                id="groups",
                title=f"{numeric[0]} by {categories[0]}",
                tool="group_summary",
                params={"group_by": categories[0], "value": numeric[0]},
                depends_on=checked,
            )
        )
    if dates:
        value = numeric[0] if numeric else None
        tasks.append(
            PlannedTask(
                id="trend",
                title=f"{value or 'Rows'} over time",
                tool="trend_over_time",
                params={"date_column": dates[0], "value": value},
                depends_on=checked,
            )
        )
    return tasks


def _groups(profile: DatasetProfile, most: int) -> list[str]:
    """Colunas de categoria com 2 a ``most`` valores diferentes."""
    return [
        column.name
        for column in profile.columns
        if column.kind in (ColumnKind.CATEGORICAL, ColumnKind.BOOLEAN)
        and 2 <= column.unique <= most
    ]


def _statistical_tasks(profile: DatasetProfile) -> list[PlannedTask]:
    """Testes escolhidos pelas colunas: normalidade, grupos, categorias e correlações."""
    checked = ["missing", "duplicates"]
    numeric = _columns(profile, ColumnKind.NUMERIC)
    groups = _groups(profile, statistician.MAX_GROUPS)
    categories = _groups(profile, statistician.MAX_CATEGORIES)
    tasks: list[PlannedTask] = []
    if numeric:
        tasks.append(
            PlannedTask(
                id="normality", title="Normality", tool="normality_test", depends_on=checked
            )
        )
    if groups:
        for i, value in enumerate(numeric[:3], start=1):
            tasks.append(
                PlannedTask(
                    id=f"compare{i}",
                    title=f"{value} between {groups[0]} groups",
                    tool="compare_groups",
                    params={"group_by": groups[0], "value": value},
                    depends_on=checked,
                )
            )
    if len(categories) >= 2:
        a, b = categories[:2]
        tasks.append(
            PlannedTask(
                id="association",
                title=f"{a} and {b}",
                tool="association_test",
                params={"column_a": a, "column_b": b},
                depends_on=checked,
            )
        )
    pairs = [(a, b) for i, a in enumerate(numeric) for b in numeric[i + 1 :]]
    for i, (a, b) in enumerate(pairs[:2], start=1):
        tasks.append(
            PlannedTask(
                id=f"corr{i}",
                title=f"Correlation of {a} and {b}",
                tool="correlation_test",
                params={"column_a": a, "column_b": b},
                depends_on=checked,
            )
        )
    return tasks


def _anomaly_tasks(profile: DatasetProfile) -> list[PlannedTask]:
    """Do método mais simples (uma coluna) ao mais completo (todas juntas)."""
    if not _columns(profile, ColumnKind.NUMERIC):
        return []  # sem números, só as checagens de qualidade
    checked = ["missing", "duplicates"]
    methods = [
        ("iqr", "Outliers by column (IQR)", "iqr_outliers"),
        ("robust_z", "Outliers by column (robust z-score)", "robust_zscore"),
        ("forest", "Unusual rows (Isolation Forest)", "isolation_forest"),
        ("lof", "Unusual rows (LOF)", "local_outlier_factor"),
    ]
    return [
        PlannedTask(id=task_id, title=title, tool=tool, depends_on=checked)
        for task_id, title, tool in methods
    ]


def _learning_tasks(profile: DatasetProfile, target: str | None) -> list[PlannedTask]:
    """Com coluna-alvo: comparar modelos. Sem ela: procurar grupos (clusterização)."""
    checked = ["missing", "duplicates"]
    if target:
        return [
            PlannedTask(
                id="models",
                title=f"Models that predict {target}",
                tool="train_models",
                params={"target": target},
                depends_on=checked,
            )
        ]
    if not _columns(profile, ColumnKind.NUMERIC):
        return []
    return [
        PlannedTask(
            id="groups", title="Groups of similar rows", tool="clustering", depends_on=checked
        )
    ]


def tool_catalog() -> list[dict[str, Any]]:
    """Descrição das ferramentas para o LLM planejar (nome, dono, parâmetros)."""
    return [
        {
            "tool": spec.name,
            "agent": spec.agent.value,
            "description": spec.description,
            "params": spec.params.model_json_schema(),
        }
        for spec in TOOLS.values()
    ]
