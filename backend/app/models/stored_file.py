"""Cópia dos arquivos no banco (ADR-0024).

Só é usada quando ``STORAGE_BACKEND=database``: em hospedagens que apagam o
disco (como o plano grátis do Render), esta tabela guarda uma cópia de cada
arquivo, e o disco vira só um cache. Na instalação com Docker fica vazia.
"""

from __future__ import annotations

from sqlalchemy import BigInteger, LargeBinary, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, CreatedAtMixin


class StoredFile(CreatedAtMixin, Base):
    __tablename__ = "stored_files"

    # A mesma chave usada no disco, ex.: ``datasets/<id>/v1.parquet``.
    key: Mapped[str] = mapped_column(String(255), primary_key=True)
    content: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    # Guardado à parte para somar o espaço usado sem ler o conteúdo.
    size: Mapped[int] = mapped_column(BigInteger, nullable=False)
