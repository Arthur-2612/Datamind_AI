"""add anomaly detection analysis type

Aceita o tipo de análise "anomaly_detection" (ADR-0016), do mesmo jeito que a
migration 0005: a CHECK constraint é apagada e criada de novo.

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-20 14:00:00+00:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

NAME = "ck_analyses_type_valid"
BEFORE = "'data_quality', 'exploratory', 'statistical'"


def upgrade() -> None:
    op.drop_constraint(op.f(NAME), "analyses", type_="check")
    op.create_check_constraint(
        op.f(NAME), "analyses", f"analysis_type IN ({BEFORE}, 'anomaly_detection')"
    )


def downgrade() -> None:
    op.execute("DELETE FROM analyses WHERE analysis_type = 'anomaly_detection'")
    op.drop_constraint(op.f(NAME), "analyses", type_="check")
    op.create_check_constraint(op.f(NAME), "analyses", f"analysis_type IN ({BEFORE})")
