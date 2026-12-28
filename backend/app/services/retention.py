"""Retenção: apaga de vez o que passou do prazo (ADR-0019, item 7.7).

Quando a pessoa exclui um projeto, dataset ou modelo, ele só some das telas
(exclusão lógica, ``deleted_at``). Depois de ``RETENTION_DAYS_DELETED`` dias,
esta rotina apaga as linhas do banco **e os arquivos** no disco. Também limpa
registros que só servem por um tempo: eventos de análises antigas, sessões
vencidas, tokens de recuperação de senha e auditoria muito antiga.

Ordem das operações, pensada para nunca deixar o banco apontando para um
arquivo que não existe:

1. Dentro de uma transação, com uma trava do PostgreSQL para que só uma
   execução rode por vez (mesmo com várias cópias da API), anotamos os
   arquivos e apagamos as linhas.
2. Só depois do commit apagamos os arquivos. Se isso falhar, sobra um
   arquivo órfão (inofensivo, registrado no log), nunca o contrário. As cópias
   no banco, quando existem (ADR-0024), saem na própria transação.
"""

from __future__ import annotations

import asyncio
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta
from typing import Any, cast

from sqlalchemy import ColumnElement, CursorResult, Delete, delete, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.logging import get_logger
from app.database.base import utcnow
from app.infrastructure.storage import LocalStorage, UnsafePathError
from app.models import (
    Analysis,
    AnalysisEvent,
    AuditLog,
    Dataset,
    DatasetVersion,
    MlModel,
    PasswordResetToken,
    Project,
    UserSession,
)
from app.services.audit import AuditService

logger = get_logger("app.retention")

# Número fixo da trava consultiva (pg_try_advisory_xact_lock). Qualquer número
# serve, desde que nenhuma outra parte do sistema use o mesmo.
RETENTION_LOCK_ID = 7_007_001


@dataclass
class RetentionResult:
    """O que uma execução apagou. ``skipped`` = outra execução já estava rodando."""

    skipped: bool = False
    projects: int = 0
    datasets: int = 0
    models: int = 0
    analysis_events: int = 0
    sessions: int = 0
    password_resets: int = 0
    audit_logs: int = 0
    files: int = 0
    files_failed: int = 0
    file_keys: list[str] = field(default_factory=list, repr=False)

    def counts(self) -> dict[str, int]:
        data = asdict(self)
        data.pop("file_keys")
        data.pop("skipped")
        return data


async def run_retention(
    session_factory: async_sessionmaker[AsyncSession],
    storage: LocalStorage,
    settings: Settings,
    now: datetime | None = None,
) -> RetentionResult:
    """Uma execução completa. ``now`` existe para os testes controlarem as datas."""
    now = now or utcnow()
    async with session_factory() as db:
        locked = await db.scalar(
            text("SELECT pg_try_advisory_xact_lock(:id)"), {"id": RETENTION_LOCK_ID}
        )
        if not locked:
            logger.info("retention_skipped_already_running")
            return RetentionResult(skipped=True)
        result = await _purge_rows(db, settings, now)
        # Os arquivos só são apagados depois do commit; a auditoria registra
        # quantos foram marcados para sair.
        await storage.forget(db, set(result.file_keys))
        summary = {**result.counts(), "files": len(set(result.file_keys))}
        summary.pop("files_failed")
        if any(summary.values()):
            AuditService(db).record("retention.purged", resource_type="retention", metadata=summary)
        await db.commit()  # a trava é liberada aqui, junto com a transação

    _remove_files(storage, result)
    logger.info("retention_finished", **result.counts())
    return result


async def _purge_rows(db: AsyncSession, settings: Settings, now: datetime) -> RetentionResult:
    result = RetentionResult()
    deleted_before = now - timedelta(days=settings.retention_days_deleted)

    # 1. Projetos excluídos: levam junto datasets, versões, análises, conversas
    #    e modelos (ON DELETE CASCADE). Antes, anotamos os arquivos de tudo isso.
    old_projects = select(Project.id).where(Project.deleted_at < deleted_before)
    result.file_keys += await _dataset_files(db, Dataset.project_id.in_(old_projects))
    result.file_keys += await _model_files(db, MlModel.project_id.in_(old_projects))
    result.projects = await _delete(db, delete(Project).where(Project.id.in_(old_projects)))

    # 2. Datasets excluídos (de projetos que continuam existindo).
    old_datasets = select(Dataset.id).where(Dataset.deleted_at < deleted_before)
    result.file_keys += await _dataset_files(db, Dataset.id.in_(old_datasets))
    result.file_keys += await _model_files(db, MlModel.dataset_id.in_(old_datasets))
    result.datasets = await _delete(db, delete(Dataset).where(Dataset.id.in_(old_datasets)))

    # 3. Modelos excluídos. O arquivo já foi apagado na exclusão; apagar de
    #    novo não faz mal e cobre uma falha daquela hora.
    old_models = MlModel.deleted_at < deleted_before
    result.file_keys += await _model_files(db, old_models)
    result.models = await _delete(db, delete(MlModel).where(old_models))

    # 4. Eventos de análises que terminaram há muito tempo. Os resultados
    #    continuam nas tarefas; só a linha do tempo detalhada deixa de existir.
    events_before = now - timedelta(days=settings.retention_days_events)
    finished = select(Analysis.id).where(Analysis.finished_at < events_before)
    result.analysis_events = await _delete(
        db, delete(AnalysisEvent).where(AnalysisEvent.analysis_id.in_(finished))
    )

    # 5. Sessões vencidas ou revogadas há mais de N dias.
    sessions_before = now - timedelta(days=settings.retention_days_sessions)
    result.sessions = await _delete(
        db,
        delete(UserSession).where(
            or_(UserSession.expires_at < sessions_before, UserSession.revoked_at < sessions_before)
        ),
    )

    # 6. Tokens de recuperação de senha vencidos.
    tokens_before = now - timedelta(days=settings.retention_days_reset_tokens)
    result.password_resets = await _delete(
        db, delete(PasswordResetToken).where(PasswordResetToken.expires_at < tokens_before)
    )

    # 7. Auditoria antiga.
    audit_before = now - timedelta(days=settings.retention_days_audit)
    result.audit_logs = await _delete(
        db, delete(AuditLog).where(AuditLog.created_at < audit_before)
    )
    return result


async def _delete(db: AsyncSession, statement: Delete) -> int:
    """Executa um DELETE e devolve quantas linhas saíram."""
    outcome = cast(CursorResult[Any], await db.execute(statement))
    return int(outcome.rowcount or 0)


async def _dataset_files(db: AsyncSession, condition: ColumnElement[bool]) -> list[str]:
    originals = await db.scalars(select(Dataset.storage_key).where(condition))
    versions = await db.scalars(
        select(DatasetVersion.storage_key)
        .join(Dataset, DatasetVersion.dataset_id == Dataset.id)
        .where(condition)
    )
    return [*originals, *versions]


async def _model_files(db: AsyncSession, condition: ColumnElement[bool]) -> list[str]:
    return list(await db.scalars(select(MlModel.artifact_path).where(condition)))


def _remove_files(storage: LocalStorage, result: RetentionResult) -> None:
    """Apaga os arquivos anotados e as pastas que ficarem vazias."""
    for key in sorted(set(result.file_keys)):
        try:
            path = storage.path(key)
            path.unlink(missing_ok=True)
            result.files += 1
            # datasets/<id>/ ou models/<projeto>/: some quando fica vazia. Ela
            # pode já não existir, se a hospedagem apagou o disco (ADR-0024).
            folder = path.parent
            if folder != storage.root and folder.is_dir() and not any(folder.iterdir()):
                folder.rmdir()
        except (OSError, UnsafePathError):
            result.files_failed += 1
            logger.warning("retention_file_not_removed", key=key, exc_info=True)


# Primeira execução alguns minutos depois de a API subir: não atrasa a
# inicialização nem compete com os health checks do Docker.
FIRST_RUN_DELAY_SECONDS = 600


async def retention_loop(
    session_factory: async_sessionmaker[AsyncSession],
    storage: LocalStorage,
    settings: Settings,
    first_delay: float = FIRST_RUN_DELAY_SECONDS,
) -> None:
    """Roda a retenção para sempre, a cada ``RETENTION_INTERVAL_HOURS``.

    Um erro numa execução fica no log e a próxima tenta de novo: a retenção
    não pode derrubar a API.
    """
    await asyncio.sleep(first_delay)
    while True:
        try:
            await run_retention(session_factory, storage, settings)
        except Exception:
            logger.exception("retention_failed")
        await asyncio.sleep(settings.retention_interval_hours * 3600)
