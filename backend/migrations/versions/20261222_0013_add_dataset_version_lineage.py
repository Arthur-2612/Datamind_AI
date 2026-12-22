"""add dataset version lineage

Cada versão passa a guardar de onde veio, o próprio status, o perfil e a
receita de limpeza que a criou (ADR-0020). As versões que já existem são
todas a versão 1 de um dataset pronto: ficam "ready" e recebem o perfil que
hoje está na tabela ``datasets``.

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-22 00:37:16.107161+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0013"
down_revision: str | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("dataset_versions", sa.Column("parent_version_id", sa.UUID(), nullable=True))
    op.add_column("dataset_versions", sa.Column("created_by", sa.UUID(), nullable=True))
    # O padrão "ready" vale só para preencher as linhas que já existem; depois
    # ele é retirado, e o código sempre informa o status.
    op.add_column(
        "dataset_versions",
        sa.Column("status", sa.String(length=16), nullable=False, server_default="ready"),
    )
    op.alter_column("dataset_versions", "status", server_default=None)
    op.add_column(
        "dataset_versions", sa.Column("error_message", sa.String(length=500), nullable=True)
    )
    op.add_column("dataset_versions", sa.Column("column_count", sa.Integer(), nullable=True))
    op.add_column(
        "dataset_versions",
        sa.Column("profile", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column(
        "dataset_versions",
        sa.Column(
            "transformation_metadata", postgresql.JSONB(astext_type=sa.Text()), nullable=True
        ),
    )
    # Uma versão em processamento ainda não sabe quantas linhas terá.
    op.alter_column("dataset_versions", "row_count", existing_type=sa.BIGINT(), nullable=True)
    op.create_foreign_key(
        op.f("fk_dataset_versions_parent_version_id_dataset_versions"),
        "dataset_versions",
        "dataset_versions",
        ["parent_version_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        op.f("fk_dataset_versions_created_by_users"),
        "dataset_versions",
        "users",
        ["created_by"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_check_constraint(
        "status_valid", "dataset_versions", "status IN ('processing', 'ready', 'failed')"
    )
    op.create_check_constraint("version_number_positive", "dataset_versions", "version_number >= 1")
    # A versão 1 recebe o perfil e quem enviou o arquivo, copiados do dataset.
    op.execute(
        """
        UPDATE dataset_versions AS v
        SET column_count = d.column_count, profile = d.profile, created_by = d.uploaded_by
        FROM datasets AS d
        WHERE v.dataset_id = d.id
        """
    )


def downgrade() -> None:
    # O esquema antigo não tem status: versões que não ficaram prontas não
    # têm como ser representadas e são removidas.
    op.execute("DELETE FROM dataset_versions WHERE status <> 'ready'")
    op.drop_constraint(
        op.f("ck_dataset_versions_version_number_positive"), "dataset_versions", type_="check"
    )
    op.drop_constraint(op.f("ck_dataset_versions_status_valid"), "dataset_versions", type_="check")
    op.drop_constraint(
        op.f("fk_dataset_versions_created_by_users"), "dataset_versions", type_="foreignkey"
    )
    op.drop_constraint(
        op.f("fk_dataset_versions_parent_version_id_dataset_versions"),
        "dataset_versions",
        type_="foreignkey",
    )
    op.alter_column("dataset_versions", "row_count", existing_type=sa.BIGINT(), nullable=False)
    op.drop_column("dataset_versions", "transformation_metadata")
    op.drop_column("dataset_versions", "profile")
    op.drop_column("dataset_versions", "column_count")
    op.drop_column("dataset_versions", "error_message")
    op.drop_column("dataset_versions", "status")
    op.drop_column("dataset_versions", "created_by")
    op.drop_column("dataset_versions", "parent_version_id")
