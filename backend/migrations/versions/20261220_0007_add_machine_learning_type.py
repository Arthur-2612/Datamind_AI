"""add machine learning type and target column

Aceita o tipo "machine_learning" e guarda a coluna a prever (ADR-0016).

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-20 16:00:00+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NAME = "ck_analyses_type_valid"
BEFORE = "'data_quality', 'exploratory', 'statistical', 'anomaly_detection'"


def upgrade() -> None:
    op.add_column("analyses", sa.Column("target_column", sa.String(length=255), nullable=True))
    op.drop_constraint(op.f(NAME), "analyses", type_="check")
    op.create_check_constraint(
        op.f(NAME), "analyses", f"analysis_type IN ({BEFORE}, 'machine_learning')"
    )


def downgrade() -> None:
    op.execute("DELETE FROM analyses WHERE analysis_type = 'machine_learning'")
    op.drop_constraint(op.f(NAME), "analyses", type_="check")
    op.create_check_constraint(op.f(NAME), "analyses", f"analysis_type IN ({BEFORE})")
    op.drop_column("analyses", "target_column")
