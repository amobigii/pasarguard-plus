"""add managed servers and tunnels

Revision ID: c7a1f2e9b4d3
Revises: b2e4d0a8c6f1
"""

import sqlalchemy as sa
from alembic import op

revision = "c7a1f2e9b4d3"
down_revision = "b2e4d0a8c6f1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "managed_servers",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("name", sa.String(64), nullable=False, unique=True),
        sa.Column("address", sa.String(256), nullable=False),
        sa.Column("ssh_username", sa.String(32), nullable=False),
        sa.Column("ssh_password", sa.String(1024), nullable=False),
        sa.Column("host_key", sa.String(128), nullable=False),
        sa.Column("ssh_port", sa.Integer(), nullable=False),
        sa.Column("address_v6", sa.String(64), nullable=False),
        sa.Column("role_vpn", sa.Boolean(), nullable=False),
        sa.Column("role_tunnel", sa.Boolean(), nullable=False),
    )
    op.create_table(
        "server_nodes",
        sa.Column(
            "node_id",
            sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
            sa.ForeignKey("nodes.id", ondelete="CASCADE"),
            primary_key=True,
            autoincrement=False,
        ),
        sa.Column("server_id", sa.Integer(), sa.ForeignKey("managed_servers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("container", sa.String(64), nullable=False),
    )
    op.create_index("ix_server_nodes_server_id", "server_nodes", ["server_id"])
    op.create_table(
        "tunnels",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("name", sa.String(10), nullable=False, unique=True),
        sa.Column("gateway_server_id", sa.Integer(), sa.ForeignKey("managed_servers.id"), nullable=False),
        sa.Column("exit_server_id", sa.Integer(), sa.ForeignKey("managed_servers.id"), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False, unique=True),
        sa.Column("paths", sa.String(64), nullable=False),
        sa.Column("forwards", sa.JSON(), nullable=False),
        sa.Column("mtu", sa.Integer(), nullable=False),
    )
    op.create_index("ix_tunnels_gateway_server_id", "tunnels", ["gateway_server_id"])
    op.create_index("ix_tunnels_exit_server_id", "tunnels", ["exit_server_id"])


def downgrade() -> None:
    op.drop_table("tunnels")
    op.drop_table("server_nodes")
    op.drop_table("managed_servers")
