"""add statistical analysis type

Aceita o tipo de análise "statistical" (ADR-0016). Uma CHECK constraint não
pode ser alterada no PostgreSQL: apagamos e criamos de novo com a lista nova.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-20 12:00:00+00:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NAME = "ck_analyses_type_valid"


def upgrade() -> None:
    op.drop_constraint(op.f(NAME), "analyses", type_="check")
    op.create_check_constraint(
        op.f(NAME), "analyses", "analysis_type IN ('data_quality', 'exploratory', 'statistical')"
    )


def downgrade() -> None:
    # Análises estatísticas não cabem na regra antiga: elas são apagadas
    # (as tarefas vão junto, pelo ON DELETE CASCADE).
    op.execute("DELETE FROM analyses WHERE analysis_type = 'statistical'")
    op.drop_constraint(op.f(NAME), "analyses", type_="check")
    op.create_check_constraint(
        op.f(NAME), "analyses", "analysis_type IN ('data_quality', 'exploratory')"
    )
