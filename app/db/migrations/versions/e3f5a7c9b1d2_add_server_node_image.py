"""remember which image a managed node runs

Revision ID: e3f5a7c9b1d2
Revises: d8b2c4a6e1f5
"""

import sqlalchemy as sa
from alembic import op

revision = "e3f5a7c9b1d2"
down_revision = "d8b2c4a6e1f5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("server_nodes", sa.Column("image", sa.String(256), nullable=False, server_default=""))


def downgrade() -> None:
    op.drop_column("server_nodes", "image")
