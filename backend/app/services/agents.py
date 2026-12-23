"""Monitoramento dos agentes: números reais das tarefas de cada um.

Uma única consulta agrupa as tarefas da pessoa por agente. As durações vêm de
``finished_at - started_at`` de cada tarefa; a mediana é calculada pelo
PostgreSQL (``percentile_cont``). Valem as mesmas regras de visibilidade das
análises: tarefas de projetos ou datasets apagados não entram na conta.
"""

from __future__ import annotations

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.analysis.tools import TOOLS, Agent
from app.i18n import Locale, localize
from app.models import Analysis, AnalysisTask, Dataset, Project, User
from app.schemas.agent import AgentStats, AgentTool

_FINISHED = ("completed", "failed")


async def agent_stats(db: AsyncSession, user: User, locale: Locale = "en") -> list[AgentStats]:
    # Duração em milissegundos (extract epoch dá segundos, com fração).
    duration = func.extract("epoch", AnalysisTask.finished_at - AnalysisTask.started_at) * 1000
    timed = and_(
        AnalysisTask.status.in_(_FINISHED),
        AnalysisTask.started_at.is_not(None),
        AnalysisTask.finished_at.is_not(None),
    )
    query = (
        select(
            AnalysisTask.agent,
            func.count().filter(AnalysisTask.status == "completed"),
            func.count().filter(AnalysisTask.status == "failed"),
            func.count().filter(AnalysisTask.status == "skipped"),
            func.avg(duration).filter(timed),
            func.percentile_cont(0.5).within_group(duration).filter(timed),
            func.max(AnalysisTask.finished_at),
        )
        .join(Analysis, AnalysisTask.analysis_id == Analysis.id)
        .join(Dataset, Analysis.dataset_id == Dataset.id)
        .join(Project, Dataset.project_id == Project.id)
        .where(
            Project.user_id == user.id,
            Project.deleted_at.is_(None),
            Dataset.deleted_at.is_(None),
        )
        .group_by(AnalysisTask.agent)
    )
    rows = {row[0]: row[1:] for row in await db.execute(query)}

    stats = []
    # Todos os agentes aparecem, na ordem do registro, mesmo sem tarefas ainda.
    for agent in Agent:
        completed, failed, skipped, mean, median, last_run = rows.get(
            agent.value, (0, 0, 0, None, None, None)
        )
        executed = completed + failed
        stats.append(
            AgentStats(
                agent=agent,
                tools=[
                    AgentTool(
                        name=tool.name,
                        title=localize(tool.title, locale),
                        description=localize(tool.description, locale),
                        heavy=tool.heavy,
                    )
                    for tool in TOOLS.values()
                    if tool.agent == agent
                ],
                tasks_completed=completed,
                tasks_failed=failed,
                tasks_skipped=skipped,
                success_rate=completed / executed if executed else None,
                mean_duration_ms=float(mean) if mean is not None else None,
                median_duration_ms=float(median) if median is not None else None,
                last_run_at=last_run,
            )
        )
    return stats
