"""Relatórios: a análise concluída é o relatório (ADR-0018, item 1).

Não existe tabela de relatórios: o id do relatório é o id da análise, e o
conteúdo vem de ``analyses.report`` e dos resultados das tarefas. O PDF e o
CSV são montados na hora do download.
"""

from __future__ import annotations

import re
import uuid

from sqlalchemy.ext.asyncio import AsyncSession

from app.analysis.localize import localize_report, protected_columns
from app.analysis.report import Report
from app.analysis.results import ToolResult
from app.core.errors import NotFoundError
from app.i18n import Locale, localize
from app.models import Analysis, DatasetVersion, User
from app.reports import pdf
from app.reports.csv_export import to_csv
from app.schemas.analysis import AnalysisStatus, TaskStatus
from app.services import analyses
from app.services.analyses import AnalysisFilters


class ReportNotFoundError(NotFoundError):
    code = "report_not_found"
    message = "Report not found."


async def list_reports(
    db: AsyncSession,
    user: User,
    project_id: uuid.UUID | None,
    limit: int,
    offset: int,
) -> list[Analysis]:
    """Análises concluídas do usuário que têm relatório, das mais novas às mais antigas."""
    filters = AnalysisFilters(
        project_id=project_id,
        status=AnalysisStatus.COMPLETED,
        with_report=True,
        limit=limit,
        offset=offset,
    )
    return await analyses.search_analyses(db, user, filters)


async def get_report(db: AsyncSession, user: User, analysis_id: uuid.UUID) -> Analysis:
    """A análise, se ela for do usuário e já tiver relatório (404 nos outros casos)."""
    try:
        analysis = await analyses.get_analysis(db, user, analysis_id)
    except NotFoundError:
        raise ReportNotFoundError() from None
    if analysis.report is None:
        raise ReportNotFoundError()
    return analysis


async def build_document(
    db: AsyncSession, analysis: Analysis, locale: Locale = "en"
) -> pdf.ReportDocument:
    """Junta tudo que o PDF mostra, sem nenhum cálculo novo, no idioma pedido."""
    version = await db.get(DatasetVersion, analysis.dataset_version_id)
    assert version is not None  # a chave estrangeira garante que existe
    protected = protected_columns(version.profile)
    title = f"{pdf.TYPE_LABEL.get(analysis.analysis_type, 'Analysis')} report"
    return pdf.ReportDocument(
        title=localize(title, locale),
        project=analysis.project_name,
        dataset=analysis.dataset_name,
        dataset_version=version.version_number,
        question=analysis.question,
        created_at=analysis.created_at,
        finished_at=analysis.finished_at,
        report=localize_report(Report.model_validate(analysis.report), locale, protected),
        locale=locale,
        sections=[
            pdf.section(task, locale, protected)
            for task in analysis.tasks
            if task.status == TaskStatus.COMPLETED and task.result is not None
        ],
    )


def table_csv(analysis: Analysis, task_key: str, index: int) -> tuple[str, str]:
    """O CSV da ``index``-ésima tabela (começa em 0) do passo ``task_key`` e seu título."""
    for task in analysis.tasks:
        if task.key == task_key and task.result is not None:
            tables = ToolResult.model_validate(task.result).tables
            if 0 <= index < len(tables):
                table = tables[index]
                return to_csv(table.columns, table.rows), table.title
    raise NotFoundError("Table not found.", code="table_not_found")


def file_name(*parts: str) -> str:
    """Nome de arquivo seguro para o cabeçalho ``Content-Disposition``.

    Só letras, números e hífens: o título vem dos resultados (às vezes com
    nome de coluna do dataset) e não pode quebrar o cabeçalho HTTP.
    """
    text = "-".join(parts).lower()
    slug = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    return slug[:80].strip("-") or "report"
