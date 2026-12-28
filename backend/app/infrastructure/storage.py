"""Armazenamento dos arquivos: planilhas, versões e modelos treinados.

Os arquivos dos usuários ficam numa pasta raiz (STORAGE_ROOT), organizados
por "chaves" como ``datasets/<id>/original.csv``. Usamos chaves em vez de
caminhos livres para que nenhum dado vindo do usuário vire caminho no disco.

Há dois modos (STORAGE_BACKEND):

- ``local`` (o padrão): o disco é o lugar definitivo dos arquivos;
- ``database`` (ADR-0024): para hospedagens que apagam o disco. Cada arquivo
  ganha uma cópia na tabela ``stored_files``, e o disco vira só um cache.

Quem usa o armazenamento segue a mesma receita nos dois modos: ``prepare``
para gravar, ``save`` para guardar e ``load`` antes de ler.
"""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import Collection
from http import HTTPStatus
from pathlib import Path

from sqlalchemy import delete, func, insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError
from app.models import StoredFile


class UnsafePathError(ValueError):
    """A chave tentou sair da pasta raiz (ex.: ``../../etc/passwd``)."""


class StorageFullError(AppError):
    status_code = HTTPStatus.INSUFFICIENT_STORAGE
    code = "storage_full"
    message = "This server has no space left for new files."


class LocalStorage:
    def __init__(self, root: str | Path) -> None:
        self.root = Path(root).resolve()

    def path(self, key: str) -> Path:
        """Converte uma chave num caminho real, garantindo que fica dentro da raiz.

        Isso evita o ataque de "path traversal", em que alguém usa ``..``
        para ler ou escrever arquivos fora da pasta permitida.
        """
        candidate = (self.root / key).resolve()
        if not candidate.is_relative_to(self.root) or candidate == self.root:
            raise UnsafePathError(f"Invalid storage key: {key!r}")
        return candidate

    def prepare(self, key: str) -> Path:
        """Devolve o caminho da chave, criando as pastas intermediárias."""
        target = self.path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        return target

    def delete(self, key: str) -> None:
        """Apaga o arquivo do disco."""
        self.path(key).unlink(missing_ok=True)

    # Os métodos abaixo recebem a sessão do banco para que a cópia do arquivo
    # entre (ou saia) na mesma transação do registro que aponta para ele.

    async def save(self, db: AsyncSession, key: str) -> None:
        """Guarda de forma definitiva um arquivo já gravado no disco."""
        # Neste modo o disco já é o lugar definitivo: não há nada a fazer.

    async def load(self, db: AsyncSession, key: str) -> Path:  # noqa: ARG002
        """O caminho de um arquivo guardado, pronto para ser lido."""
        return self.path(key)

    async def forget(self, db: AsyncSession, keys: Collection[str]) -> None:
        """Apaga as cópias guardadas fora do disco."""


class DatabaseStorage(LocalStorage):
    """Disco como cache e uma cópia de cada arquivo no PostgreSQL (ADR-0024)."""

    def __init__(self, root: str | Path, max_total_bytes: int) -> None:
        super().__init__(root)
        self.max_total_bytes = max_total_bytes

    async def save(self, db: AsyncSession, key: str) -> None:
        content = await asyncio.to_thread(self.path(key).read_bytes)
        used = await db.scalar(select(func.coalesce(func.sum(StoredFile.size), 0)))
        if int(used or 0) + len(content) > self.max_total_bytes:
            raise StorageFullError()
        # ``insert`` direto, e não ``db.add``: assim a sessão não segura uma
        # cópia do arquivo na memória até ser fechada.
        await db.execute(insert(StoredFile).values(key=key, content=content, size=len(content)))

    async def load(self, db: AsyncSession, key: str) -> Path:
        target = self.path(key)
        if target.is_file():
            return target
        content = await db.scalar(select(StoredFile.content).where(StoredFile.key == key))
        if content is not None:
            await asyncio.to_thread(self._restore, key, content)
        return target  # sem cópia, quem for ler recebe o erro de arquivo ausente

    async def forget(self, db: AsyncSession, keys: Collection[str]) -> None:
        if keys:
            await db.execute(delete(StoredFile).where(StoredFile.key.in_(keys)))

    def _restore(self, key: str, content: bytes) -> None:
        """Grava com outro nome e só então troca pelo nome certo.

        A troca é instantânea: dois pedidos ao mesmo tempo nunca leem um
        arquivo pela metade.
        """
        target = self.prepare(key)
        partial = target.with_name(f"{target.name}.{uuid.uuid4().hex}.part")
        partial.write_bytes(content)
        partial.replace(target)


def create_storage(settings: Settings) -> LocalStorage:
    if settings.storage_backend == "database":
        return DatabaseStorage(settings.storage_root, settings.storage_max_total_bytes)
    return LocalStorage(settings.storage_root)
