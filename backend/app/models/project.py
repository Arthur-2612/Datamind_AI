"""Tabela de projetos.

Um projeto é uma "pasta" do usuário que agrupa datasets (e, nas próximas
fases, análises e relatórios). Cada projeto pertence a um único usuário.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Project(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "projects"

    # Dono do projeto. Se o usuário for apagado, os projetos dele vão junto (CASCADE).
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(String(1000))

    # "Exclusão lógica": em vez de apagar a linha, guardamos a data da exclusão.
    # Projetos com deleted_at preenchido ficam invisíveis para o usuário.
    deleted_at: Mapped[datetime | None] = mapped_column()

    __table_args__ = (
        # O mesmo usuário não pode ter dois projetos ativos com o mesmo nome.
        # "postgresql_where" faz o índice valer só para projetos não excluídos.
        Index(
            "uq_projects_user_id_name_active",
            "user_id",
            "name",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )
