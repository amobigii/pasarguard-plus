"""add tunnel protection

Revision ID: d8b2c4a6e1f5
Revises: c7a1f2e9b4d3
"""

import sqlalchemy as sa
from alembic import op

revision = "d8b2c4a6e1f5"
down_revision = "c7a1f2e9b4d3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("tunnels", sa.Column("protection", sa.String(16), nullable=False, server_default="none"))


def downgrade() -> None:
    op.drop_column("tunnels", "protection")
