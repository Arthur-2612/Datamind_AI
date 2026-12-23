"""Rotas dos relatórios: lista e download em PDF ou CSV (ADR-0018)."""

from __future__ import annotations

import asyncio
import uuid
from enum import StrEnum
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from app.analysis.localize import read_analysis
from app.api.deps import EXPORT_LIMIT, CurrentUser, DbSession, RequestLocale
from app.api.v1.analyses import MAX_PAGE
from app.core.errors import AppError, ErrorResponse
from app.reports import pdf
from app.schemas.analysis import AnalysisRead
from app.services import reports as service

router = APIRouter(tags=["reports"])

_ERRORS: dict[int | str, dict[str, object]] = {
    401: {"model": ErrorResponse},
    404: {"model": ErrorResponse},
}


class ExportFormat(StrEnum):
    PDF = "pdf"
    CSV = "csv"


class MissingTableError(AppError):
    status_code = 422
    code = "table_required"
    message = "A CSV download needs the step (task) and the table number."


@router.get("/reports", response_model=list[AnalysisRead], responses=_ERRORS)
async def list_reports(
    user: CurrentUser,
    db: DbSession,
    locale: RequestLocale,
    project_id: uuid.UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[AnalysisRead]:
    """Relatórios do usuário. O id de cada relatório é o id da análise."""
    items = await service.list_reports(db, user, project_id, limit, offset)
    return [read_analysis(a, locale) for a in items]


@router.get(
    "/reports/{analysis_id}/download",
    response_class=Response,
    responses={
        **_ERRORS,
        422: {"model": ErrorResponse},
        200: {"content": {"application/pdf": {}, "text/csv": {}}},
    },
    dependencies=[Depends(EXPORT_LIMIT)],
)
async def download_report(
    analysis_id: uuid.UUID,
    user: CurrentUser,
    db: DbSession,
    locale: RequestLocale,
    export_format: Annotated[ExportFormat, Query(alias="format")] = ExportFormat.PDF,
    task: Annotated[str | None, Query(max_length=32)] = None,
    table: Annotated[int | None, Query(ge=0)] = None,
) -> Response:
    """O relatório em PDF, ou uma tabela de resultado em CSV (``task`` + ``table``)."""
    analysis = await service.get_report(db, user, analysis_id)
    if export_format == ExportFormat.CSV:
        if task is None or table is None:
            raise MissingTableError()
        content, title = service.table_csv(analysis, task, table)
        return _attachment(content.encode("utf-8"), "text/csv; charset=utf-8", title, "csv")

    document = await service.build_document(db, analysis, locale)
    # O WeasyPrint trabalha sem pausas (CPU): num thread, a API continua
    # atendendo outros pedidos enquanto o PDF é montado.
    content_pdf = await asyncio.to_thread(pdf.render_pdf, document)
    name = f"{analysis.dataset_name} {document.title}"
    return _attachment(content_pdf, "application/pdf", name, "pdf")


def _attachment(content: bytes, media_type: str, title: str, extension: str) -> Response:
    return Response(
        content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{service.file_name(title)}.{extension}"',
            # O relatório é privado: nenhum cache intermediário deve guardar.
            "Cache-Control": "private, no-store",
        },
    )
