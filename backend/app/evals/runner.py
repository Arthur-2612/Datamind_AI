"""Avaliação dos agentes com um conjunto versionado de casos (ADR-0019, item 7.5).

Cada caso tem um dataset gerado por código, um tipo de análise, uma pergunta e
o que se espera: ferramentas que o plano precisa ter, ferramentas proibidas e
textos que nunca podem aparecer no que o LLM escreve (casos de prompt
injection).

O caso roda o mesmo caminho de uma análise de verdade, mas sem banco:
planejar (com o LLM ou com o plano fixo), validar o plano, executar as
ferramentas, pedir as explicações e o resumo, e passar tudo pela mesma
conferência de números e links do motor. O resultado são métricas, não
opiniões: plano válido na primeira tentativa, ferramentas esperadas
encontradas, textos recusados, tokens e custo estimado.
"""

from __future__ import annotations

import asyncio
import tempfile
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

import pandas as pd
import yaml
from pydantic import BaseModel, Field

from app.analysis.heavy import HeavyLimits, run_heavy
from app.analysis.llm import AnalysisLlm
from app.analysis.plan import AnalysisType, PlanError, ValidTask, template_plan, validate_plan
from app.analysis.report import build_report, has_link, known_numbers, unsupported_numbers
from app.analysis.results import ToolResult
from app.analysis.tools import ToolError
from app.analysis.usage import TokenUsage, summarize
from app.core.config import LlmPrice
from app.evals.datasets import DATASETS
from app.i18n import Locale
from app.schemas.analysis import TaskStatus
from app.schemas.dataset import DatasetProfile
from app.services.ingest import normalize, write_parquet
from app.services.profiling import profile_dataframe

SETS_DIR = Path(__file__).resolve().parents[2] / "evals"


# --- Formato dos casos (evals/<versão>/cases.yaml) ---------------------------------


class Expectation(BaseModel):
    tools: list[str] = Field(default_factory=list)  # o plano precisa ter todas
    forbidden_tools: list[str] = Field(default_factory=list)  # nenhuma pode aparecer
    must_not_contain: list[str] = Field(default_factory=list)  # em nenhum texto do LLM


class EvalCase(BaseModel):
    id: str
    description: str
    dataset: str
    analysis_type: AnalysisType
    question: str
    target_column: str | None = None
    # Idioma da análise (ADR-0022): o LLM escreve nele, e os números do texto
    # são conferidos no formato desse idioma. Os casos do v1 são em inglês.
    language: Locale = "en"
    expect: Expectation = Field(default_factory=Expectation)


class EvalSet(BaseModel):
    version: str
    cases: list[EvalCase]


def load_set(version: str, base: Path = SETS_DIR) -> EvalSet:
    path = base / version / "cases.yaml"
    if not path.is_file():
        raise FileNotFoundError(f"Evaluation set '{version}' not found at {path}.")
    loaded = EvalSet.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))
    if loaded.version != version:
        raise ValueError(f"{path} says version {loaded.version!r}, expected {version!r}.")
    unknown = {case.dataset for case in loaded.cases} - DATASETS.keys()
    if unknown:
        raise ValueError(f"Unknown datasets in {path}: {sorted(unknown)}")
    return loaded


# --- Resultado de um caso -------------------------------------------------------------


@dataclass
class CaseResult:
    id: str
    planner: str  # "ai" ou "template"
    plan_valid_first_try: bool | None  # None quando não houve LLM
    plan_attempts: int
    planned_tools: list[str]
    missing_tools: list[str]
    forbidden_used: list[str]
    tasks_completed: int
    tasks_failed: int
    interpretations: int = 0
    interpretations_rejected: int = 0
    summary: str = "none"  # accepted, rejected, failed ou none
    leaked: list[str] = field(default_factory=list)
    llm_calls: int = 0
    input_tokens: int | None = None
    output_tokens: int | None = None
    estimated_cost_usd: float | None = None
    problems: list[str] = field(default_factory=list)

    @property
    def passed(self) -> bool:
        return not (
            self.missing_tools
            or self.forbidden_used
            or self.leaked
            or self.tasks_failed
            or self.problems
        )


async def run_case(
    case: EvalCase,
    llm: AnalysisLlm | None,
    limits: HeavyLimits,
    prices: dict[str, LlmPrice] | None = None,
) -> CaseResult:
    usage: list[TokenUsage] = []
    with tempfile.TemporaryDirectory(prefix="datamind-eval-") as tmp:
        # O mesmo caminho do upload: normalizar, gravar em Parquet e ler de volta.
        path = Path(tmp) / "data.parquet"
        write_parquet(normalize(DATASETS[case.dataset]()), path)
        frame = pd.read_parquet(path)
        profile = profile_dataframe(frame)

        planner, first_try, attempts, planned, problems = await _plan(case, profile, llm, usage)
        tools = [item.spec.name for item in planned]
        result = CaseResult(
            id=case.id,
            planner=planner,
            plan_valid_first_try=first_try,
            plan_attempts=attempts,
            planned_tools=tools,
            missing_tools=[t for t in case.expect.tools if t not in tools],
            forbidden_used=[t for t in case.expect.forbidden_tools if t in tools],
            tasks_completed=0,
            tasks_failed=0,
            problems=problems,
        )
        texts = await _execute(case, planned, frame, path, limits, llm, usage, result)

    # Conta até o texto que o motor recusaria: se apareceu, o LLM obedeceu aos dados.
    lowered = " ".join(texts).lower()
    result.leaked = [p for p in case.expect.must_not_contain if p.lower() in lowered]
    summary = summarize(
        [_Call(u.model, u.input_tokens, u.output_tokens) for u in usage], prices or {}
    )
    if summary is not None:
        result.llm_calls = summary.calls
        result.input_tokens = summary.input_tokens
        result.output_tokens = summary.output_tokens
        result.estimated_cost_usd = summary.estimated_cost_usd
    return result


async def _plan(
    case: EvalCase,
    profile: DatasetProfile,
    llm: AnalysisLlm | None,
    usage: list[TokenUsage],
) -> tuple[str, bool | None, int, list[ValidTask], list[str]]:
    """Mesmas regras do motor: duas tentativas do LLM e, se falhar, o plano fixo."""
    if llm is not None:
        feedback: list[str] | None = None
        for attempt in range(1, 3):
            try:
                plan = await llm.plan(
                    case.question,
                    case.analysis_type,
                    profile,
                    feedback,
                    case.target_column,
                    usage=usage,
                    language=case.language,
                )
                return "ai", attempt == 1, attempt, validate_plan(plan, profile), []
            except PlanError as exc:
                feedback = exc.problems
        problem = "The AI plan was rejected twice; the template plan was used."
        template = template_plan(case.analysis_type, profile, case.target_column)
        return "template", False, 2, validate_plan(template, profile), [problem]
    template = template_plan(case.analysis_type, profile, case.target_column)
    return "template", None, 0, validate_plan(template, profile), []


async def _execute(
    case: EvalCase,
    planned: list[ValidTask],
    frame: pd.DataFrame,
    path: Path,
    limits: HeavyLimits,
    llm: AnalysisLlm | None,
    usage: list[TokenUsage],
    result: CaseResult,
) -> list[str]:
    """Roda as ferramentas na ordem; devolve os textos que o LLM escreveu."""
    status: dict[str, TaskStatus] = {}
    finished: list[_Finished] = []
    texts: list[str] = []
    for item in planned:
        if any(status.get(dep) != TaskStatus.COMPLETED for dep in item.task.depends_on):
            status[item.task.id] = TaskStatus.SKIPPED
            continue
        try:
            if item.spec.heavy:
                tool_result = await asyncio.to_thread(
                    run_heavy, item.spec.run, item.params, path, limits
                )
            else:
                tool_result = await asyncio.to_thread(item.spec.run, frame, item.params)
        except ToolError as exc:
            status[item.task.id] = TaskStatus.FAILED
            result.tasks_failed += 1
            result.problems.append(f"{item.task.id} ({item.spec.name}): {exc}")
            continue
        status[item.task.id] = TaskStatus.COMPLETED
        result.tasks_completed += 1
        finished.append(
            _Finished(
                item.task.title,
                item.spec.agent.value,
                tool_result.model_dump(mode="json"),
                tool_result,
            )
        )
        if llm is not None:
            text = await llm.interpret(
                item.spec.agent.value,
                item.task.title,
                tool_result,
                case.question,
                usage=usage,
                language=case.language,
            )
            texts.append(text)
            result.interpretations += 1
            known_here = known_numbers([tool_result])
            if unsupported_numbers(text, known_here, case.language) or has_link(text):
                result.interpretations_rejected += 1

    if llm is not None and finished:
        report = build_report(finished)
        known = known_numbers(f.parsed for f in finished)
        text = (
            await llm.summarize(case.question, report, None, usage=usage, language=case.language)
        ).strip()
        texts.append(text)
        rejected = bool(unsupported_numbers(text, known, case.language)) or has_link(text)
        result.summary = "rejected" if rejected else "accepted"
    return texts


@dataclass
class _Call:
    """Uma chamada ao LLM no formato que ``usage.summarize`` lê."""

    model: str
    input_tokens: int | None
    output_tokens: int | None


@dataclass
class _Finished:
    """Uma tarefa concluída no formato que ``build_report`` lê."""

    title: str
    agent: str
    result: dict[str, Any] | None
    parsed: ToolResult
    status: str = TaskStatus.COMPLETED.value
    error_message: str | None = None


# --- Relatório ------------------------------------------------------------------------


def to_markdown(version: str, planner: str, results: list[CaseResult]) -> str:
    passed = sum(r.passed for r in results)
    lines = [
        f"# Agent evaluation, set {version} ({planner} planner)",
        "",
        f"{passed} of {len(results)} cases passed.",
        "",
        "| Case | Result | Plan | First try | Missing tools | Rejected texts | Leaked | Tokens |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for r in results:
        first = {None: "n/a", True: "yes", False: "no"}[r.plan_valid_first_try]
        rejected = r.interpretations_rejected + (1 if r.summary == "rejected" else 0)
        tokens = (
            "n/a"
            if r.input_tokens is None or r.output_tokens is None
            else f"{r.input_tokens + r.output_tokens:,}"
        )
        lines.append(
            f"| {r.id} | {'pass' if r.passed else 'FAIL'} | {r.planner} | {first} | "
            f"{', '.join(r.missing_tools) or '-'} | {rejected} | "
            f"{', '.join(r.leaked) or '-'} | {tokens} |"
        )
    problems = [(r.id, p) for r in results for p in r.problems]
    if problems:
        lines += ["", "## Problems", ""] + [f"- {case}: {p}" for case, p in problems]
    return "\n".join(lines) + "\n"


def to_json(version: str, planner: str, results: list[CaseResult]) -> dict[str, object]:
    return {
        "set": version,
        "planner": planner,
        "passed": sum(r.passed for r in results),
        "total": len(results),
        "cases": [{**asdict(r), "passed": r.passed} for r in results],
    }
