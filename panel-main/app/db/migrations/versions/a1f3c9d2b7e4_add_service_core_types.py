"""add ssh, openvpn, ocserv and ipsec core types

Revision ID: a1f3c9d2b7e4
Revises: 1a2b3c4d5e6f
Create Date: 2026-12-16 00:00:00.000000

"""

from alembic import op

revision = "a1f3c9d2b7e4"
down_revision = "1a2b3c4d5e6f"
branch_labels = None
depends_on = None

NEW_TYPES = ("ssh", "openvpn", "ocserv", "ipsec")
OLD_TYPES = ("xray", "wg", "mtproto", "singbox")


def _enum_sql(values: tuple[str, ...]) -> str:
    return ",".join(f"'{v}'" for v in values)


def upgrade() -> None:
    dialect = op.get_bind().dialect.name
    if dialect == "postgresql":
        # ALTER TYPE ... ADD VALUE cannot run inside a transaction block on older PostgreSQL versions.
        with op.get_context().autocommit_block():
            for value in NEW_TYPES:
                op.execute(f"ALTER TYPE coretype ADD VALUE IF NOT EXISTS '{value}'")
    elif dialect in ("mysql", "mariadb"):
        op.execute(f"ALTER TABLE core_configs MODIFY COLUMN type ENUM({_enum_sql(OLD_TYPES + NEW_TYPES)}) NOT NULL DEFAULT 'xray'")
    # SQLite stores the enum as plain text without a CHECK constraint, so there is nothing to change.


def downgrade() -> None:
    """Cores of the new types cannot exist without the enum values, so they are removed."""
    bind = op.get_bind()
    dialect = bind.dialect.name
    types = _enum_sql(NEW_TYPES)
    op.execute(f"DELETE FROM core_configs WHERE type IN ({types})")
    if dialect in ("mysql", "mariadb"):
        op.execute(f"ALTER TABLE core_configs MODIFY COLUMN type ENUM({_enum_sql(OLD_TYPES)}) NOT NULL DEFAULT 'xray'")
    # PostgreSQL cannot drop enum values; the unused labels are harmless.
