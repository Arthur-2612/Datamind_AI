"""Regras de negócio das análises: criar, consultar e cancelar.

A execução em si fica em ``app/analysis/engine.py``.
"""

from __future__ import annotations

import uuid
from dataclasses import asdict, dataclass

from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.analysis.plan import AnalysisType
from app.analysis.tools.ml_engineer import TARGET_KINDS
from app.analysis.usage import summarize as summarize_usage
from app.core.config import Settings
from app.core.errors import AppError, ConflictError, NotFoundError
from app.database.base import utcnow
from app.i18n import Locale
from app.models import Analysis, Dataset, DatasetVersion, LlmCall, Project, User
from app.schemas.analysis import (
    ACTIVE_STATUSES,
    AnalysisCreate,
    AnalysisDetail,
    AnalysisStatus,
    LlmUsageRead,
)
from app.schemas.dataset import DatasetProfile, DatasetStatus, VersionStatus
from app.services import datasets

RECENT_LIMIT = 50


class LlmUnavailableError(AppError):
    status_code = 422
    code = "llm_unavailable"
    message = "Free-text questions need a language model, and none is configured."


class InvalidVersionError(AppError):
    status_code = 422
    code = "invalid_version"
    message = "The dataset version cannot be used."


class InvalidTargetError(AppError):
    status_code = 422
    code = "invalid_target"
    message = "The target column cannot be used."


def _visible_analyses(user: User) -> Select[Analysis]:
    """Base de toda consulta: análises de datasets e projetos ativos do usuário."""
    return (
        select(Analysis)
        .join(Dataset, Analysis.dataset_id == Dataset.id)
        .join(Project, Dataset.project_id == Project.id)
        .where(
            Project.user_id == user.id,
            Project.deleted_at.is_(None),
            Dataset.deleted_at.is_(None),
        )
        .order_by(Analysis.created_at.desc())
    )


async def list_analyses(
    db: AsyncSession, user: User, dataset_id: uuid.UUID | None = None
) -> list[Analysis]:
    """Análises recentes de um dataset (404 se ele não for do usuário) ou de todos."""
    if dataset_id is not None:
        await datasets.get_dataset(db, user, dataset_id)
    return await search_analyses(db, user, AnalysisFilters(dataset_id=dataset_id))


@dataclass(frozen=True)
class AnalysisFilters:
    """Filtros do histórico. ``None`` = sem filtro naquele campo."""

    project_id: uuid.UUID | None = None
    dataset_id: uuid.UUID | None = None
    analysis_type: AnalysisType | None = None
    status: AnalysisStatus | None = None
    # Só análises com relatório (a página de relatórios usa este filtro).
    with_report: bool = False
    limit: int = RECENT_LIMIT
    offset: int = 0


async def search_analyses(db: AsyncSession, user: User, filters: AnalysisFilters) -> list[Analysis]:
    # Os filtros só estreitam _visible_analyses: um id de projeto ou dataset de
    # outra pessoa simplesmente não encontra nada.
    query = _visible_analyses(user)
    if filters.project_id is not None:
        query = query.where(Dataset.project_id == filters.project_id)
    if filters.dataset_id is not None:
        query = query.where(Analysis.dataset_id == filters.dataset_id)
    if filters.analysis_type is not None:
        query = query.where(Analysis.analysis_type == filters.analysis_type)
    if filters.status is not None:
        query = query.where(Analysis.status == filters.status)
    if filters.with_report:
        query = query.where(Analysis.report.is_not(None))
    # Desempate pelo id: com datas iguais, a ordem continua estável entre páginas.
    query = query.order_by(Analysis.id.desc()).limit(filters.limit).offset(filters.offset)
    return list(await db.scalars(query))


async def get_analysis(db: AsyncSession, user: User, analysis_id: uuid.UUID) -> Analysis:
    analysis = await db.scalar(_visible_analyses(user).where(Analysis.id == analysis_id))
    if analysis is None:
        raise NotFoundError("Analysis not found.", code="analysis_not_found")
    return analysis


async def create_analysis(
    db: AsyncSession,
    user: User,
    dataset_id: uuid.UUID,
    data: AnalysisCreate,
    llm_available: bool,
    language: Locale = "en",
) -> Analysis:
    analysis = await prepare_analysis(db, user, dataset_id, data, llm_available, language)
    await db.commit()
    return await get_analysis(db, user, analysis.id)


async def prepare_analysis(
    db: AsyncSession,
    user: User,
    dataset_id: uuid.UUID,
    data: AnalysisCreate,
    llm_available: bool,
    language: Locale = "en",
) -> Analysis:
    """Confere as regras e acrescenta a análise à transação, sem gravar.

    Separado de ``create_analysis`` para o chat gravar a análise e a mensagem
    juntas: ou as duas existem, ou nenhuma.
    """
    dataset = await datasets.get_dataset(db, user, dataset_id)
    if dataset.status != DatasetStatus.READY:
        raise ConflictError("The dataset is not ready yet.", code="dataset_not_ready")
    if data.question and not llm_available:
        raise LlmUnavailableError()
    version = await _chosen_version(db, dataset, data.dataset_version_id)
    if data.target_column:
        _check_target(version, data.target_column)

    # Uma análise por vez em cada dataset: evita enfileirar trabalho repetido.
    running = await db.scalar(
        select(Analysis.id).where(
            Analysis.dataset_id == dataset.id, Analysis.status.in_(ACTIVE_STATUSES)
        )
    )
    if running is not None:
        raise ConflictError(
            "An analysis of this dataset is already running.", code="analysis_in_progress"
        )

    analysis = Analysis(
        dataset_id=dataset.id,
        dataset_version_id=version.id,
        created_by=user.id,
        analysis_type=data.analysis_type,
        question=data.question,
        target_column=data.target_column,
        status=AnalysisStatus.QUEUED,
        language=language,
    )
    db.add(analysis)
    await db.flush()  # gera o id sem terminar a transação
    return analysis


async def _chosen_version(
    db: AsyncSession, dataset: Dataset, version_id: uuid.UUID | None
) -> DatasetVersion:
    """A versão pedida (pronta e deste dataset) ou, sem pedido, a atual."""
    if version_id is None:
        version = await datasets.current_version(db, dataset.id)
        if version is None:  # não deveria acontecer com o dataset "ready"
            raise ConflictError("The dataset is not ready yet.", code="dataset_not_ready")
        return version
    version = await db.get(DatasetVersion, version_id)
    if version is None or version.dataset_id != dataset.id:
        raise InvalidVersionError("This version does not belong to the dataset.")
    if version.status != VersionStatus.READY:
        raise InvalidVersionError(f"Version {version.version_number} is not ready.")
    return version


def _check_target(version: DatasetVersion, target: str) -> None:
    """A coluna-alvo precisa existir na versão e ser número ou categoria."""
    profile = DatasetProfile.model_validate(version.profile)
    kinds = {column.name: column.kind for column in profile.columns}
    if target not in kinds:
        raise InvalidTargetError(f"Column '{target}' does not exist in this dataset.")
    if kinds[target] not in TARGET_KINDS:
        raise InvalidTargetError(
            f"Column '{target}' is {kinds[target].value}; choose a numeric or category column."
        )


async def cancel_analysis(db: AsyncSession, user: User, analysis_id: uuid.UUID) -> Analysis:
    """Pede o cancelamento. O motor confere o pedido entre uma tarefa e outra."""
    analysis = await get_analysis(db, user, analysis_id)
    if analysis.status not in ACTIVE_STATUSES:
        raise ConflictError("The analysis has already finished.", code="analysis_finished")
    analysis.cancel_requested_at = utcnow()
    if analysis.status == AnalysisStatus.QUEUED:
        # Ainda não começou: dá para cancelar na hora.
        analysis.status = AnalysisStatus.CANCELLED
        analysis.finished_at = analysis.cancel_requested_at
    await db.commit()
    return await get_analysis(db, user, analysis_id)


async def analysis_detail(
    db: AsyncSession, analysis: Analysis, settings: Settings
) -> AnalysisDetail:
    """Detalhe da análise com o uso do LLM somado por análise e por passo."""
    calls = list(
        await db.scalars(
            select(LlmCall).where(LlmCall.analysis_id == analysis.id).order_by(LlmCall.created_at)
        )
    )
    detail = AnalysisDetail.model_validate(analysis)

    def usage(items: list[LlmCall]) -> LlmUsageRead | None:
        summary = summarize_usage(items, settings.llm_prices)
        return None if summary is None else LlmUsageRead(**asdict(summary))

    detail.llm_usage = usage(calls)
    for task in detail.tasks:
        task.llm_usage = usage([call for call in calls if call.task_key == task.key])
    if analysis.llm_model is not None:
        detail.llm_budget_tokens = settings.llm_max_tokens_per_analysis
    return detail
