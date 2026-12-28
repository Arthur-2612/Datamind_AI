"""Versões de um dataset criadas por limpeza (ADR-0020).

O caminho tem duas partes, como o upload:

1. ``create_version`` (durante o pedido HTTP): confere as regras e a receita,
   grava a versão com status "processing" e responde 202. Se a receita tem
   algum problema, nada é gravado.
2. ``process_version`` (em segundo plano): lê a versão base, aplica a receita,
   grava o Parquet novo e o perfil. Se falhar, só a versão nova falha: a base
   e o dataset continuam como estavam.
"""

from __future__ import annotations

import asyncio
import uuid
from dataclasses import asdict
from http import HTTPStatus
from pathlib import Path
from typing import Any

import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.errors import AppError, ConflictError, NotFoundError
from app.core.logging import get_logger
from app.infrastructure.storage import LocalStorage, StorageFullError
from app.models import Dataset, DatasetVersion, User
from app.schemas.dataset import DatasetProfile, DatasetStatus, VersionStatus
from app.schemas.dataset_version import VersionCreate
from app.services import datasets
from app.services.audit import AuditService
from app.services.cleaning import CleaningError, Recipe, StepResult, apply_recipe, check_recipe
from app.services.ingest import write_parquet
from app.services.profiling import profile_dataframe

logger = get_logger("app.dataset_versions")

UNEXPECTED = "The cleaning failed because of an unexpected error."


class InvalidRecipeError(AppError):
    status_code = HTTPStatus.UNPROCESSABLE_ENTITY
    code = "invalid_recipe"
    message = "The cleaning cannot run as described."


# --- Consultas --------------------------------------------------------------------


async def list_versions(
    db: AsyncSession, user: User, dataset_id: uuid.UUID
) -> list[DatasetVersion]:
    """Versões do dataset, da mais nova para a mais antiga."""
    dataset = await datasets.get_dataset(db, user, dataset_id)  # 404 se não for do usuário
    query = (
        select(DatasetVersion)
        .where(DatasetVersion.dataset_id == dataset.id)
        .order_by(DatasetVersion.version_number.desc())
    )
    return list(await db.scalars(query))


async def get_version(
    db: AsyncSession, user: User, dataset_id: uuid.UUID, number: int
) -> DatasetVersion:
    dataset = await datasets.get_dataset(db, user, dataset_id)
    version = await db.scalar(
        select(DatasetVersion).where(
            DatasetVersion.dataset_id == dataset.id, DatasetVersion.version_number == number
        )
    )
    if version is None:
        raise NotFoundError(f"Version {number} of this dataset was not found.")
    return version


# --- 1. Pedido de limpeza -----------------------------------------------------------


async def _check_room_for_version(
    db: AsyncSession, dataset_id: uuid.UUID, settings: Settings
) -> int:
    """Recusa se já há uma limpeza rodando ou se o limite de versões chegou.

    Devolve o número da última versão, para a nova ser a próxima.
    """
    # Uma limpeza por vez em cada dataset.
    busy = await db.scalar(
        select(DatasetVersion.id).where(
            DatasetVersion.dataset_id == dataset_id,
            DatasetVersion.status == VersionStatus.PROCESSING,
        )
    )
    if busy is not None:
        raise ConflictError("Another cleaning is still running.", code="version_in_progress")

    count, last = (
        await db.execute(
            select(func.count(), func.max(DatasetVersion.version_number)).where(
                DatasetVersion.dataset_id == dataset_id
            )
        )
    ).one()
    if count >= settings.dataset_max_versions:
        raise ConflictError(
            f"A dataset can have at most {settings.dataset_max_versions} versions.",
            code="too_many_versions",
        )

    return int(last or 0)


async def create_version(
    db: AsyncSession, user: User, dataset_id: uuid.UUID, data: VersionCreate, settings: Settings
) -> DatasetVersion:
    dataset = await datasets.get_dataset(db, user, dataset_id)
    if dataset.status != DatasetStatus.READY:
        raise ConflictError("The dataset is not ready yet.", code="dataset_not_ready")

    last = await _check_room_for_version(db, dataset.id, settings)

    base = await datasets.ready_version(db, dataset, data.base_version)
    recipe = Recipe(operations=data.operations)
    problems = check_recipe(
        recipe, DatasetProfile.model_validate(base.profile), settings.cleaning_max_operations
    )
    if problems:
        raise InvalidRecipeError(details={"problems": problems})

    number = last + 1
    version = DatasetVersion(
        dataset_id=dataset.id,
        version_number=number,
        storage_key=f"datasets/{dataset.id}/v{number}.parquet",
        parent_version_id=base.id,
        created_by=user.id,
        status=VersionStatus.PROCESSING,
        transformation_metadata={
            "base_version": base.version_number,
            "operations": [step.model_dump(mode="json") for step in recipe.operations],
            "results": [],
        },
    )
    db.add(version)
    AuditService(db).record(
        "dataset.version_created",
        user_id=user.id,
        resource_type="dataset",
        resource_id=dataset.id,
        metadata={
            "version_number": number,
            "base_version": base.version_number,
            "operations": len(recipe.operations),
        },
    )
    try:
        await db.commit()
    except IntegrityError:
        # Dois pedidos ao mesmo tempo tentaram o mesmo número: um deles perde.
        await db.rollback()
        raise ConflictError(
            "Another cleaning is still running.", code="version_in_progress"
        ) from None
    return version


# --- 2. Processamento em segundo plano ------------------------------------------------


def _clean(
    source: Path, recipe: Recipe, target: Path
) -> tuple[int, int, dict[str, Any], list[StepResult]]:
    """Roda numa thread: lê a base, aplica a receita, grava e calcula o perfil."""
    frame = pd.read_parquet(source)
    cleaned, results = apply_recipe(frame, recipe)
    write_parquet(cleaned, target)
    profile = profile_dataframe(cleaned).model_dump(mode="json")
    return len(cleaned), len(cleaned.columns), profile, results


async def process_version(
    session_factory: async_sessionmaker[AsyncSession], storage: LocalStorage, version_id: uuid.UUID
) -> None:
    async with session_factory() as db:
        version = await db.get(DatasetVersion, version_id)
        if version is None or version.status != VersionStatus.PROCESSING:
            return
        base = (
            await db.get(DatasetVersion, version.parent_version_id)
            if version.parent_version_id
            else None
        )
        if base is None:
            await _mark_failed(db, version, "The base version no longer exists.")
            return

        meta = dict(version.transformation_metadata or {})
        recipe = Recipe.model_validate({"operations": meta.get("operations", [])})
        target = storage.prepare(version.storage_key)
        try:
            rows, columns, profile, results = await asyncio.to_thread(
                _clean, await storage.load(db, base.storage_key), recipe, target
            )
            await storage.save(db, version.storage_key)
        except (CleaningError, StorageFullError) as exc:
            target.unlink(missing_ok=True)
            await _mark_failed(db, version, str(exc))
            return
        except Exception:
            # Sem isso a versão ficaria "processing" para sempre.
            logger.exception("dataset_version_failed", version_id=str(version_id))
            target.unlink(missing_ok=True)
            await _mark_failed(db, version, UNEXPECTED)
            return

        version.status = VersionStatus.READY
        version.row_count = rows
        version.column_count = columns
        version.profile = profile
        # Atribuímos um dicionário novo: o SQLAlchemy só percebe a troca do
        # valor, não mudanças dentro do dicionário antigo.
        version.transformation_metadata = {**meta, "results": [asdict(r) for r in results]}
        await db.flush()

        # O dataset guarda a cópia da versão atual; só muda se for esta.
        current = await datasets.current_version(db, version.dataset_id)
        dataset = await db.get(Dataset, version.dataset_id)
        if dataset is not None and current is not None and current.id == version.id:
            dataset.row_count = rows
            dataset.column_count = columns
            dataset.profile = profile
        await db.commit()
        logger.info("dataset_version_ready", version_id=str(version_id), rows=rows)


async def _mark_failed(db: AsyncSession, version: DatasetVersion, message: str) -> None:
    version.status = VersionStatus.FAILED
    version.error_message = message[:500]
    await db.commit()
