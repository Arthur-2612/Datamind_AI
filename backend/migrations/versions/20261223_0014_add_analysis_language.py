"""add analysis language

O idioma em que a análise foi pedida (ADR-0022). O texto escrito pelo modelo
de linguagem (plano, explicações e resumo) sai nesse idioma, e a tela mostra
qual foi. As análises que já existem foram todas feitas em inglês.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-23 12:00:00.000000+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014"
down_revision: str | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NAME = "ck_analyses_language_valid"


def upgrade() -> None:
    op.add_column(
        "analyses",
        sa.Column("language", sa.String(length=2), nullable=False, server_default="en"),
    )
    op.create_check_constraint(op.f(NAME), "analyses", "language IN ('en', 'pt')")


def downgrade() -> None:
    op.drop_constraint(op.f(NAME), "analyses", type_="check")
    op.drop_column("analyses", "language")
