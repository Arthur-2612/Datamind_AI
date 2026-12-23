"""Motor de análises (ADR-0015): monta o plano e executa as tarefas em ordem.

Passo a passo de ``run_analysis``:

1. carrega a análise e o perfil do dataset;
2. **planeja**: com pergunta e LLM, pede o plano ao LLM; senão, usa o template;
3. **valida** o plano (``validate_plan``) e grava uma linha por tarefa;
4. lê o Parquet **uma vez** e executa cada tarefa na ordem das dependências;
5. entre uma tarefa e outra, confere se alguém pediu para cancelar;
6. com LLM, pede uma explicação curta de cada resultado;
7. se um treino recomendou um modelo, registra-o em ``ml_models`` (ADR-0018).

Roda depois da resposta HTTP (``BackgroundTasks``), com sua própria sessão do
banco. O pandas roda numa thread para não travar a API.
"""

from __future__ import annotations

import asyncio
import uuid
from dataclasses import dataclass
from pathlib import Path

import pandas as pd
from opentelemetry import trace
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.analysis.events import EventType, emit
from app.analysis.heavy import HeavyLimits, run_heavy
from app.analysis.llm import AnalysisLlm
from app.analysis.plan import (
    AnalysisType,
    ExecutionPlan,
    PlanError,
    ValidTask,
    template_plan,
    validate_plan,
)
from app.analysis.report import (
    MAX_SUMMARY_CHARS,
    Report,
    build_report,
    has_link,
    known_numbers,
    unsupported_numbers,
)
from app.analysis.results import ToolResult
from app.analysis.tools import ToolError
from app.analysis.usage import TokenUsage
from app.core.config import get_settings
from app.core.ids import uuid7
from app.core.logging import get_logger
from app.database.base import utcnow
from app.i18n import Locale
from app.infrastructure.storage import LocalStorage
from app.ml.artifacts import SavedModel, model_key
from app.models import Analysis, AnalysisTask, DatasetVersion, LlmCall, MlModel
from app.schemas.analysis import ACTIVE_STATUSES, AnalysisStatus, TaskStatus
from app.schemas.dataset import DatasetProfile

logger = get_logger(__name__)
# Sem coletor configurado o tracer não faz nada (custo zero). Os atributos dos
# spans são só ids, nomes e status: nunca dados do usuário (ADR-0019).
tracer = trace.get_tracer("datamind.analysis")

INTERRUPTED = "The analysis stopped because the server restarted. Run it again."
UNEXPECTED_TASK = "The task failed because of an unexpected error."
UNEXPECTED = "The analysis failed because of an unexpected error."
NO_LLM_SUMMARY = "No language model is configured, so there is no written summary."
FAILED_SUMMARY = "The written summary could not be generated."
UNGROUNDED_SUMMARY = (
    "The written summary was left out because it used numbers that are not in the results."
)
AI_PLAN_FAILED = "The AI plan could not be used, so the standard plan for this type was run."
BUDGET_SPENT = (
    "The language model budget for this analysis ({budget:,} tokens) ran out, so the "
    "remaining steps have no written explanation and there is no written summary."
)


class _LlmMeter:
    """O LLM de uma análise, com registro de cada chamada e orçamento de tokens.

    Tem os mesmos métodos do LLM, mas antes de devolver a resposta grava uma
    linha em ``llm_calls`` com os tokens informados pelo provedor. Quando o
    total passa de ``LLM_MAX_TOKENS_PER_ANALYSIS``, ``exhausted`` fica
    verdadeiro e o motor para de chamar o LLM: o resto da análise roda como no
    modo sem LLM (ADR-0006), e os resultados das ferramentas não mudam.
    """

    def __init__(self, db: AsyncSession, analysis: Analysis, llm: AnalysisLlm, budget: int):
        self._db = db
        self._analysis = analysis
        self._llm = llm
        self.budget = budget
        self.used = 0
        # O texto do LLM sai no idioma em que a análise foi pedida (ADR-0022).
        self.language: Locale = "pt" if analysis.language == "pt" else "en"

    @property
    def model(self) -> str:
        return self._llm.model

    @property
    def exhausted(self) -> bool:
        return self.used >= self.budget

    def _record(
        self, purpose: str, agent: str, task_key: str | None, usage: list[TokenUsage]
    ) -> None:
        for call in usage:
            self.used += call.total
            self._db.add(
                LlmCall(
                    analysis_id=self._analysis.id,
                    task_key=task_key,
                    agent=agent,
                    purpose=purpose,
                    model=call.model[:100],
                    input_tokens=call.input_tokens,
                    output_tokens=call.output_tokens,
                    duration_ms=call.duration_ms,
                )
            )

    async def plan(
        self,
        question: str,
        analysis_type: AnalysisType,
        profile: DatasetProfile,
        feedback: list[str] | None,
        target: str | None,
    ) -> ExecutionPlan:
        usage: list[TokenUsage] = []
        try:
            return await self._llm.plan(
                question,
                analysis_type,
                profile,
                feedback,
                target,
                usage=usage,
                language=self.language,
            )
        finally:
            # Grava mesmo quando o plano vem inválido: os tokens foram gastos.
            self._record("plan", "orchestrator", None, usage)

    async def interpret(self, task: AnalysisTask, result: ToolResult, question: str | None) -> str:
        usage: list[TokenUsage] = []
        try:
            return await self._llm.interpret(
                task.agent, task.title, result, question, usage=usage, language=self.language
            )
        finally:
            self._record("interpret", task.agent, task.key, usage)

    async def summarize(
        self, question: str | None, report: Report, feedback: list[str] | None
    ) -> str:
        usage: list[TokenUsage] = []
        try:
            return await self._llm.summarize(
                question, report, feedback, usage=usage, language=self.language
            )
        finally:
            self._record("summarize", "report_writer", None, usage)


async def run_analysis(
    session_factory: async_sessionmaker[AsyncSession],
    storage: LocalStorage,
    llm: AnalysisLlm | None,
    analysis_id: uuid.UUID,
) -> None:
    async with session_factory() as db:
        analysis = await db.get(Analysis, analysis_id)
        if analysis is None or analysis.status != AnalysisStatus.QUEUED:
            return  # já cancelada (ou rodando em outro lugar)
        span_attributes = {"analysis.id": str(analysis.id), "analysis.type": analysis.analysis_type}
        try:
            with tracer.start_as_current_span("analysis.run", attributes=span_attributes) as span:
                await _run(db, storage, llm, analysis)
                span.set_attribute("analysis.status", analysis.status)
        except Exception:
            # Qualquer erro inesperado precisa virar "failed"; senão a análise
            # ficaria "running" para sempre.
            logger.exception("analysis_failed", analysis_id=str(analysis_id))
            # Depois de um rollback os objetos em memória ficam "vencidos";
            # por isso gravamos a falha com um UPDATE direto pelo id.
            await db.rollback()
            await emit(db, analysis_id, EventType.FAILED, payload={"message": UNEXPECTED})
            await db.execute(
                update(Analysis)
                .where(Analysis.id == analysis_id)
                .values(
                    status=AnalysisStatus.FAILED, error_message=UNEXPECTED, finished_at=utcnow()
                )
            )
            await db.execute(
                update(AnalysisTask)
                .where(
                    AnalysisTask.analysis_id == analysis_id,
                    AnalysisTask.status.in_([TaskStatus.PENDING, TaskStatus.RUNNING]),
                )
                .values(status=TaskStatus.CANCELLED)
            )
            await db.commit()


async def _run(
    db: AsyncSession, storage: LocalStorage, llm: AnalysisLlm | None, analysis: Analysis
) -> None:
    # O plano usa o perfil da versão analisada, não o da versão atual do
    # dataset: uma limpeza pode ter criado outra versão depois.
    version = await db.get(DatasetVersion, analysis.dataset_version_id)
    if version is None or version.profile is None:
        await _finish(db, analysis, AnalysisStatus.FAILED, "The dataset version is missing.")
        return
    profile = DatasetProfile.model_validate(version.profile)
    settings = get_settings()
    meter = (
        _LlmMeter(db, analysis, llm, settings.llm_max_tokens_per_analysis)
        if llm is not None
        else None
    )
    analysis.status = AnalysisStatus.PLANNING
    analysis.started_at = utcnow()
    await emit(db, analysis.id, EventType.PLANNING)
    await db.commit()

    # 1. Planejar e validar
    try:
        planned = await _make_plan(analysis, profile, meter)
    except PlanError as exc:
        await _finish(db, analysis, AnalysisStatus.FAILED, f"Invalid plan: {exc}"[:500])
        return

    tasks = [
        AnalysisTask(
            analysis_id=analysis.id,
            key=item.task.id,
            position=position,
            title=item.task.title,
            agent=item.spec.agent.value,
            tool=item.spec.name,
            params=item.params.model_dump(mode="json"),
            depends_on=item.task.depends_on,
            status=TaskStatus.PENDING,
        )
        for position, item in enumerate(planned)
    ]
    db.add_all(tasks)
    analysis.status = AnalysisStatus.RUNNING
    await emit(
        db,
        analysis.id,
        EventType.PLANNED,
        payload={
            "planner": analysis.planner,
            "tasks": [
                {"key": t.key, "title": t.title, "agent": t.agent, "depends_on": t.depends_on}
                for t in tasks
            ],
        },
    )
    await db.commit()

    # 2. Ler os dados uma vez só (a versão gravada na análise)
    path = storage.path(version.storage_key)
    frame = await asyncio.to_thread(pd.read_parquet, path)
    limits = HeavyLimits(
        memory_mb=settings.heavy_tool_memory_mb,
        timeout_seconds=settings.heavy_tool_timeout_seconds,
        max_rows=settings.heavy_tool_max_rows,
    )
    data = _TaskData(frame=frame, path=path, limits=limits, storage=storage)

    # 3. Executar em ordem
    status_by_key: dict[str, TaskStatus] = {}
    for item, task in zip(planned, tasks, strict=True):
        if await _cancel_requested(db, analysis):
            await _cancel_remaining(db, analysis, tasks)
            return
        with tracer.start_as_current_span(
            "analysis.task",
            attributes={"task.key": task.key, "task.tool": task.tool, "task.agent": task.agent},
        ) as span:
            status = await _run_task(db, meter, analysis, item, task, data, status_by_key)
            span.set_attribute("task.status", status.value)
        status_by_key[task.key] = status

    # Terminou com pelo menos um resultado? Então está "completed", mesmo que
    # algumas tarefas tenham falhado (resultado parcial, visível tarefa a tarefa).
    if TaskStatus.COMPLETED in status_by_key.values():
        analysis.report = (await _report(meter, analysis, tasks)).model_dump(mode="json")
        await _finish(db, analysis, AnalysisStatus.COMPLETED)
    else:
        await _finish(db, analysis, AnalysisStatus.FAILED, "No task could be completed.")


async def _make_plan(
    analysis: Analysis, profile: DatasetProfile, llm: _LlmMeter | None
) -> list[ValidTask]:
    analysis_type = AnalysisType(analysis.analysis_type)
    if analysis.question and llm is not None:
        analysis.llm_model = llm.model
        feedback: list[str] | None = None
        for _ in range(2):  # uma tentativa e, se o plano vier inválido, mais uma
            if llm.exhausted:
                break
            try:
                plan = await llm.plan(
                    analysis.question, analysis_type, profile, feedback, analysis.target_column
                )
                planned = validate_plan(plan, profile)
            except PlanError as exc:
                feedback = exc.problems
                continue
            except Exception:
                logger.warning("llm_plan_failed", analysis_id=str(analysis.id), exc_info=True)
                break
            analysis.planner = "ai"
            analysis.plan = plan.model_dump(mode="json")
            return planned
        analysis.plan_note = AI_PLAN_FAILED

    plan = template_plan(analysis_type, profile, analysis.target_column)
    analysis.planner = "template"
    analysis.plan = plan.model_dump(mode="json")
    return validate_plan(plan, profile)


@dataclass(frozen=True)
class _TaskData:
    """O que uma tarefa precisa para rodar: a tabela já lida (ferramentas
    leves) ou o caminho do arquivo e os limites (ferramentas pesadas)."""

    frame: pd.DataFrame
    path: Path
    limits: HeavyLimits
    storage: LocalStorage  # onde um modelo treinado é gravado


async def _run_task(
    db: AsyncSession,
    llm: _LlmMeter | None,
    analysis: Analysis,
    item: ValidTask,
    task: AnalysisTask,
    data: _TaskData,
    status_by_key: dict[str, TaskStatus],
) -> TaskStatus:
    unfinished = [key for key in task.depends_on if status_by_key.get(key) != TaskStatus.COMPLETED]
    if unfinished:
        task.status = TaskStatus.SKIPPED
        task.error_message = f"Skipped because {', '.join(unfinished)} did not complete."
        await emit(
            db, analysis.id, EventType.TASK_SKIPPED, task.key, {"message": task.error_message}
        )
        await db.commit()
        return TaskStatus.SKIPPED

    task.status = TaskStatus.RUNNING
    task.started_at = utcnow()
    await emit(
        db,
        analysis.id,
        EventType.TASK_STARTED,
        task.key,
        {"agent": task.agent, "title": task.title},
    )
    await db.commit()

    # Se a ferramenta treinar um modelo, ele é gravado neste arquivo. O id já
    # nasce aqui para que o caminho no disco e a linha do registro combinem.
    model_id = uuid7()
    model_file: Path | None = None
    registered = False
    try:
        result: ToolResult
        if item.spec.heavy:
            model_file = data.storage.prepare(model_key(analysis.dataset.project_id, model_id))
            # Processo separado: pode ser encerrado se passar dos limites.
            result = await asyncio.to_thread(
                run_heavy, item.spec.run, item.params, data.path, data.limits, model_file
            )
        else:
            result = await asyncio.to_thread(item.spec.run, data.frame, item.params)
    except ToolError as exc:
        task.status, task.error_message = TaskStatus.FAILED, str(exc)[:500]
    except Exception:
        logger.exception("analysis_task_failed", analysis_id=str(analysis.id), tool=task.tool)
        task.status, task.error_message = TaskStatus.FAILED, UNEXPECTED_TASK
    else:
        task.status = TaskStatus.COMPLETED
        if result._saved_model is not None and model_file is not None:
            version = await _register_model(db, analysis, model_id, model_file, result._saved_model)
            result.notes.append(
                f"Saved to the model registry as {result._saved_model.info.target_column} "
                f"version {version}."
            )
            registered = True
        task.result = result.model_dump(mode="json")
        if llm is not None and not llm.exhausted:
            task.interpretation = await _interpret(llm, analysis, task, result)
    task.finished_at = utcnow()
    duration_ms = round((task.finished_at - task.started_at).total_seconds() * 1000)
    if task.status == TaskStatus.COMPLETED:
        await emit(
            db, analysis.id, EventType.TASK_COMPLETED, task.key, {"duration_ms": duration_ms}
        )
    else:
        await emit(
            db,
            analysis.id,
            EventType.TASK_FAILED,
            task.key,
            {"duration_ms": duration_ms, "message": task.error_message},
        )
    await db.commit()
    if model_file is not None and not registered:
        model_file.unlink(missing_ok=True)  # treino sem modelo recomendado ou que falhou
    return TaskStatus(task.status)


async def _register_model(
    db: AsyncSession,
    analysis: Analysis,
    model_id: uuid.UUID,
    model_file: Path,
    saved: SavedModel,
) -> int:
    """Cria a linha do modelo no registro, na mesma transação que conclui a tarefa.

    A versão é a próxima do mesmo alvo no projeto, contando também as
    excluídas: um número de versão nunca é reutilizado.
    """
    project_id = analysis.dataset.project_id
    name = saved.info.target_column
    latest = await db.scalar(
        select(func.max(MlModel.model_version)).where(
            MlModel.project_id == project_id, MlModel.name == name
        )
    )
    version = (latest or 0) + 1
    info = saved.info
    db.add(
        MlModel(
            id=model_id,
            project_id=project_id,
            dataset_id=analysis.dataset_id,
            dataset_version_id=analysis.dataset_version_id,
            analysis_id=analysis.id,
            name=name,
            model_version=version,
            algorithm=info.algorithm,
            problem_type=info.problem_type,
            target_column=info.target_column,
            features=info.features,
            metrics=[m.model_dump(mode="json") for m in info.metrics],
            input_schema=[c.model_dump(mode="json") for c in info.input_schema],
            classes=info.classes,
            training_rows=info.training_rows,
            artifact_path=model_key(project_id, model_id),
            artifact_sha256=saved.sha256,
        )
    )
    logger.info("model_registered", model_id=str(model_id), file=model_file.name, version=version)
    return version


async def _interpret(
    llm: _LlmMeter, analysis: Analysis, task: AnalysisTask, result: ToolResult
) -> str | None:
    # A explicação é um extra: se o LLM falhar, o resultado calculado continua valendo.
    try:
        analysis.llm_model = llm.model
        text = (await llm.interpret(task, result, analysis.question)).strip()
    except Exception:
        logger.warning("llm_interpret_failed", analysis_id=str(analysis.id), exc_info=True)
        return None
    # A explicação passa pela mesma conferência do resumo: um número que não
    # está no resultado (ou um link) indica invenção ou instrução vinda dos
    # dados. Nesse caso a explicação é descartada e o resultado fica sozinho.
    bad = unsupported_numbers(text, known_numbers([result]), llm.language)
    if bad or has_link(text):
        logger.info(
            "llm_interpretation_rejected", analysis_id=str(analysis.id), task=task.key, numbers=bad
        )
        return None
    return text or None


async def _report(llm: _LlmMeter | None, analysis: Analysis, tasks: list[AnalysisTask]) -> Report:
    """Destaques sempre; resumo do LLM só se todos os números dele forem conferidos."""
    report = build_report(tasks)
    if llm is None:
        report.summary_note = NO_LLM_SUMMARY
        return report
    if llm.exhausted:
        report.summary_note = BUDGET_SPENT.format(budget=llm.budget)
        return report
    results = [ToolResult.model_validate(task.result) for task in tasks if task.result]
    known = known_numbers(results)
    feedback: list[str] | None = None
    for _attempt in range(2):  # uma tentativa e, se preciso, uma correção
        if llm.exhausted:
            report.summary_note = BUDGET_SPENT.format(budget=llm.budget)
            return report
        try:
            text = (await llm.summarize(analysis.question, report, feedback)).strip()
        except Exception:
            logger.warning("llm_summary_failed", analysis_id=str(analysis.id), exc_info=True)
            report.summary_note = FAILED_SUMMARY
            return report
        bad = unsupported_numbers(text, known, llm.language)
        link = has_link(text)
        if text and not bad and not link:
            report.summary = text[:MAX_SUMMARY_CHARS]
            return report
        logger.info("llm_summary_rejected", analysis_id=str(analysis.id), numbers=bad)
        feedback = []
        if bad:
            feedback.append(
                f"These numbers are not in the highlights: {', '.join(bad)}. "
                "Use only numbers that appear in the highlights."
            )
        if link:
            feedback.append("Do not include links or web addresses.")
    report.summary_note = UNGROUNDED_SUMMARY
    return report


async def _cancel_requested(db: AsyncSession, analysis: Analysis) -> bool:
    # O pedido de cancelamento é gravado por outro pedido HTTP; relemos do banco.
    requested = await db.scalar(
        select(Analysis.cancel_requested_at).where(Analysis.id == analysis.id)
    )
    return requested is not None


async def _cancel_remaining(
    db: AsyncSession, analysis: Analysis, tasks: list[AnalysisTask]
) -> None:
    for task in tasks:
        if task.status == TaskStatus.PENDING:
            task.status = TaskStatus.CANCELLED
    await _finish(db, analysis, AnalysisStatus.CANCELLED)


_FINAL_EVENT = {
    AnalysisStatus.COMPLETED: EventType.COMPLETED,
    AnalysisStatus.FAILED: EventType.FAILED,
    AnalysisStatus.CANCELLED: EventType.CANCELLED,
}


async def _finish(
    db: AsyncSession, analysis: Analysis, status: AnalysisStatus, error: str | None = None
) -> None:
    analysis.status = status
    analysis.error_message = error
    analysis.finished_at = utcnow()
    await emit(db, analysis.id, _FINAL_EVENT[status], payload={"message": error} if error else {})
    await db.commit()
    logger.info("analysis_finished", analysis_id=str(analysis.id), status=status.value)


async def fail_interrupted(session_factory: async_sessionmaker[AsyncSession]) -> int:
    """Ao ligar a API: análises que estavam rodando num desligamento viram "failed"."""
    async with session_factory() as db:
        interrupted = (
            await db.scalars(
                update(Analysis)
                .where(Analysis.status.in_(ACTIVE_STATUSES))
                .values(
                    status=AnalysisStatus.FAILED, error_message=INTERRUPTED, finished_at=utcnow()
                )
                .returning(Analysis.id)
            )
        ).all()
        for analysis_id in interrupted:
            await emit(db, analysis_id, EventType.FAILED, payload={"message": INTERRUPTED})
        await db.execute(
            update(AnalysisTask)
            .where(AnalysisTask.status.in_([TaskStatus.PENDING, TaskStatus.RUNNING]))
            .values(status=TaskStatus.CANCELLED)
        )
        await db.commit()
        return len(interrupted)
