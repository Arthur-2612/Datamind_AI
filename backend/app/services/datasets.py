"""Regras de negócio dos datasets.

O caminho de um arquivo:

1. ``create_dataset``: o pedido de upload chega. Conferimos tamanho, extensão
   e conteúdo, salvamos o arquivo e criamos o registro com status "uploaded".
   A API já responde aqui, sem esperar o processamento.
2. ``process_dataset``: roda logo depois, em segundo plano (ADR-0014). Lê a
   planilha, grava a versão 1 em Parquet e calcula o perfil. Status: "ready"
   ou "failed".
3. ``fail_interrupted``: quando a API liga, marca como falhos os datasets que
   ficaram pela metade num desligamento.

Como nos projetos, toda consulta passa pelo dono: só enxergamos datasets de
projetos do usuário logado que não foram excluídos.
"""

from __future__ import annotations

import asyncio
import hashlib
import math
import uuid
from datetime import UTC, date, datetime
from http import HTTPStatus
from pathlib import Path
from typing import IO, Any

import pyarrow.parquet as pq
from fastapi import UploadFile
from sqlalchemy import Select, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.errors import AppError, ConflictError, NotFoundError
from app.core.ids import uuid7
from app.core.logging import get_logger
from app.infrastructure.storage import LocalStorage, StorageFullError
from app.models import Dataset, DatasetVersion, Project, User
from app.schemas.dataset import DatasetPreview, DatasetStatus, FileFormat, VersionStatus
from app.services import projects
from app.services.ingest import IngestError, Limits, check_signature, ingest_file

logger = get_logger("app.datasets")

CHUNK_SIZE = 1024 * 1024  # copiamos o upload em pedaços de 1 MB
INTERRUPTED = "Processing stopped because the server restarted. Upload the file again."
VERSION_INTERRUPTED = "The cleaning stopped because the server restarted. Run it again."
UNEXPECTED = "The file could not be processed because of an unexpected error."


class FileTooLargeError(AppError):
    status_code = HTTPStatus.REQUEST_ENTITY_TOO_LARGE
    code = "file_too_large"


class UnsupportedFileError(AppError):
    status_code = HTTPStatus.UNSUPPORTED_MEDIA_TYPE
    code = "unsupported_file_type"


class InvalidFileError(AppError):
    status_code = HTTPStatus.UNPROCESSABLE_ENTITY
    code = "invalid_file"


# --- Consultas -------------------------------------------------------------


def _visible_datasets(user: User) -> Select[Dataset]:
    """Base de toda consulta: datasets ativos de projetos ativos do usuário."""
    return (
        select(Dataset)
        .join(Project, Dataset.project_id == Project.id)
        .where(
            Project.user_id == user.id,
            Project.deleted_at.is_(None),
            Dataset.deleted_at.is_(None),
        )
        .order_by(Dataset.created_at.desc())
    )


async def list_datasets(
    db: AsyncSession, user: User, project_id: uuid.UUID | None = None, limit: int | None = None
) -> list[Dataset]:
    query = _visible_datasets(user)
    if project_id is not None:
        await projects.get_project(db, user, project_id)  # 404 se o projeto não for do usuário
        query = query.where(Dataset.project_id == project_id)
    if limit is not None:
        query = query.limit(limit)
    return list(await db.scalars(query))


async def get_dataset(db: AsyncSession, user: User, dataset_id: uuid.UUID) -> Dataset:
    dataset = await db.scalar(_visible_datasets(user).where(Dataset.id == dataset_id))
    if dataset is None:
        raise NotFoundError("Dataset not found.", code="dataset_not_found")
    return dataset


async def delete_dataset(db: AsyncSession, user: User, dataset_id: uuid.UUID) -> None:
    dataset = await get_dataset(db, user, dataset_id)
    dataset.deleted_at = datetime.now(UTC)  # exclusão lógica; os arquivos são purgados depois
    await db.commit()


async def count_overview(db: AsyncSession, user: User) -> tuple[int, int, int]:
    """Quantidade de projetos, de datasets e de datasets prontos do usuário."""
    project_count = await db.scalar(
        select(func.count())
        .select_from(Project)
        .where(Project.user_id == user.id, Project.deleted_at.is_(None))
    )
    visible = _visible_datasets(user).order_by(None).subquery()
    dataset_count = await db.scalar(select(func.count()).select_from(visible))
    ready_count = await db.scalar(
        select(func.count()).select_from(visible).where(visible.c.status == DatasetStatus.READY)
    )
    return project_count or 0, dataset_count or 0, ready_count or 0


# --- 1. Upload -------------------------------------------------------------


async def create_dataset(
    db: AsyncSession,
    storage: LocalStorage,
    user: User,
    project_id: uuid.UUID,
    upload: UploadFile,
    max_bytes: int,
    *,
    max_unpacked_bytes: int | None = None,
) -> Dataset:
    project = await projects.get_project(db, user, project_id)
    filename = _clean_filename(upload.filename)
    file_format = _format_from_name(filename)

    dataset_id = uuid7()
    key = f"datasets/{dataset_id}/original.{file_format.value}"
    target = storage.prepare(key)
    try:
        # Copiar e conferir são operações de disco; rodam numa thread para não
        # travar os outros pedidos que a API está atendendo.
        size, checksum = await asyncio.to_thread(_copy_with_limit, upload.file, target, max_bytes)
        if size == 0:
            raise InvalidFileError("The file is empty.")
        await asyncio.to_thread(
            check_signature,
            target,
            file_format,
            max_unpacked_bytes=max_unpacked_bytes,
        )
        await storage.save(db, key)
    except IngestError as exc:
        storage.delete(key)
        raise InvalidFileError(str(exc)) from exc
    except AppError:
        storage.delete(key)
        raise

    dataset = Dataset(
        id=dataset_id,
        project_id=project.id,
        uploaded_by=user.id,
        original_filename=filename,
        file_format=file_format.value,
        file_size=size,
        checksum_sha256=checksum,
        storage_key=key,
        status=DatasetStatus.UPLOADED,
    )
    db.add(dataset)
    await db.commit()
    return await get_dataset(db, user, dataset_id)


def _clean_filename(name: str | None) -> str:
    """Guarda só o nome (sem pastas), com no máximo 255 caracteres."""
    base = Path(name or "").name.strip()
    if not base:
        raise InvalidFileError("The file must have a name.")
    return base[-255:]


def _format_from_name(filename: str) -> FileFormat:
    extension = Path(filename).suffix.lower().lstrip(".")
    try:
        return FileFormat(extension)
    except ValueError:
        raise UnsupportedFileError(
            "Unsupported format. Upload a CSV, XLSX, Parquet or JSON file."
        ) from None


def _copy_with_limit(source: IO[bytes], target: Path, max_bytes: int) -> tuple[int, str]:
    """Copia o upload para o disco, calculando tamanho e SHA-256 no caminho.

    Para assim que passar do limite, sem gravar o restante.
    """
    digest = hashlib.sha256()
    size = 0
    with target.open("wb") as out:
        while chunk := source.read(CHUNK_SIZE):
            size += len(chunk)
            if size > max_bytes:
                raise FileTooLargeError(
                    f"The file is larger than the {max_bytes // (1024 * 1024)} MB limit."
                )
            digest.update(chunk)
            out.write(chunk)
    return size, digest.hexdigest()


# --- 2. Processamento em segundo plano --------------------------------------


async def process_dataset(
    session_factory: async_sessionmaker[AsyncSession],
    storage: LocalStorage,
    limits: Limits,
    dataset_id: uuid.UUID,
) -> None:
    # A tarefa roda depois que o pedido terminou, então abre sua própria sessão.
    async with session_factory() as db:
        dataset = await db.get(Dataset, dataset_id)
        if dataset is None or dataset.status != DatasetStatus.UPLOADED:
            return
        dataset.status = DatasetStatus.PROCESSING
        await db.commit()

        version_key = f"datasets/{dataset_id}/v1.parquet"
        try:
            result = await asyncio.to_thread(
                ingest_file,
                await storage.load(db, dataset.storage_key),
                FileFormat(dataset.file_format),
                storage.prepare(version_key),
                limits,
            )
            await storage.save(db, version_key)
        except (IngestError, StorageFullError) as exc:
            storage.delete(version_key)
            await _mark_failed(db, dataset, str(exc))
            return
        except Exception:
            # Qualquer outra falha também precisa virar status "failed", senão o
            # dataset ficaria "processing" para sempre.
            logger.exception("dataset_processing_failed", dataset_id=str(dataset_id))
            await _mark_failed(db, dataset, UNEXPECTED)
            return

        profile = result.profile.model_dump(mode="json")
        dataset.status = DatasetStatus.READY
        # O dataset guarda uma cópia da versão atual (veja models/dataset.py).
        dataset.row_count = result.row_count
        dataset.column_count = result.column_count
        dataset.profile = profile
        db.add(
            DatasetVersion(
                dataset_id=dataset.id,
                version_number=1,
                storage_key=version_key,
                status=VersionStatus.READY,
                created_by=dataset.uploaded_by,
                row_count=result.row_count,
                column_count=result.column_count,
                profile=profile,
            )
        )
        await db.commit()
        logger.info("dataset_ready", dataset_id=str(dataset_id), rows=result.row_count)


async def _mark_failed(db: AsyncSession, dataset: Dataset, message: str) -> None:
    dataset.status = DatasetStatus.FAILED
    dataset.error_message = message[:500]
    await db.commit()


# --- 3. Recuperação ao ligar a API -------------------------------------------


async def fail_interrupted(session_factory: async_sessionmaker[AsyncSession]) -> int:
    """Marca como falhos os datasets e as versões que estavam sendo processados.

    Uma versão interrompida (uma limpeza) falha sozinha: o dataset continua
    pronto, com a versão anterior (ADR-0020).
    """
    async with session_factory() as db:
        datasets_result = await db.execute(
            update(Dataset)
            .where(Dataset.status.in_([DatasetStatus.UPLOADED, DatasetStatus.PROCESSING]))
            .values(status=DatasetStatus.FAILED, error_message=INTERRUPTED)
        )
        versions_result = await db.execute(
            update(DatasetVersion)
            .where(DatasetVersion.status == VersionStatus.PROCESSING)
            .values(status=VersionStatus.FAILED, error_message=VERSION_INTERRUPTED)
        )
        await db.commit()
        return sum(
            int(getattr(result, "rowcount", 0) or 0)
            for result in (datasets_result, versions_result)
        )


# --- Versões -------------------------------------------------------------------


async def current_version(db: AsyncSession, dataset_id: uuid.UUID) -> DatasetVersion | None:
    """A versão atual: a de maior número que está pronta."""
    return await db.scalar(
        select(DatasetVersion)
        .where(
            DatasetVersion.dataset_id == dataset_id,
            DatasetVersion.status == VersionStatus.READY,
        )
        .order_by(DatasetVersion.version_number.desc())
        .limit(1)
    )


async def ready_version(db: AsyncSession, dataset: Dataset, number: int | None) -> DatasetVersion:
    """A versão ``number`` pronta do dataset, ou a atual quando ``number`` é None."""
    if number is None:
        version = await current_version(db, dataset.id)
        if version is None:
            raise AppError("The dataset is not ready yet.", code="dataset_not_ready")
        return version
    version = await db.scalar(
        select(DatasetVersion).where(
            DatasetVersion.dataset_id == dataset.id, DatasetVersion.version_number == number
        )
    )
    if version is None:
        raise NotFoundError(f"Version {number} of this dataset was not found.")
    if version.status != VersionStatus.READY:
        raise ConflictError(f"Version {number} is not ready.", code="version_not_ready")
    return version


# --- Pré-visualização --------------------------------------------------------


async def read_preview(
    db: AsyncSession,
    storage: LocalStorage,
    user: User,
    dataset_id: uuid.UUID,
    offset: int,
    limit: int,
    version_number: int | None = None,
) -> DatasetPreview:
    dataset = await get_dataset(db, user, dataset_id)
    version = await ready_version(db, dataset, version_number)
    path = await storage.load(db, version.storage_key)
    return await asyncio.to_thread(_read_rows, path, offset, limit)


def _read_rows(path: Path, offset: int, limit: int) -> DatasetPreview:
    """Lê só os blocos ("row groups") do Parquet que contêm as linhas pedidas."""
    parquet = pq.ParquetFile(path)
    total = parquet.metadata.num_rows
    columns = list(parquet.schema_arrow.names)
    end = min(offset + limit, total)
    if offset >= end:
        return DatasetPreview(
            columns=columns, rows=[], offset=offset, limit=limit, total_rows=total
        )

    # Descobre em quais blocos estão as linhas [offset, end).
    groups: list[int] = []
    first_row_of_selection = 0
    start = 0
    for index in range(parquet.metadata.num_row_groups):
        size = parquet.metadata.row_group(index).num_rows
        if start + size > offset and start < end:
            if not groups:
                first_row_of_selection = start
            groups.append(index)
        start += size

    table = parquet.read_row_groups(groups).slice(offset - first_row_of_selection, end - offset)
    rows = [[_json_value(value) for value in row.values()] for row in table.to_pylist()]
    return DatasetPreview(columns=columns, rows=rows, offset=offset, limit=limit, total_rows=total)


def _json_value(value: Any) -> Any:
    """Converte valores do Parquet em algo que o JSON aceita."""
    if value is None or isinstance(value, bool | int | str):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None  # JSON não tem NaN nem infinito
    if isinstance(value, datetime | date):
        return value.isoformat()
    return str(value)
