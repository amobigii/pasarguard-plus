"""add ssh, openvpn, ocserv and ipsec credentials to proxy settings

Revision ID: b2e4d0a8c6f1
Revises: a1f3c9d2b7e4
Create Date: 2026-12-16 00:00:01.000000

"""

import json
from secrets import token_urlsafe

import sqlalchemy as sa
from alembic import op

revision = "b2e4d0a8c6f1"
down_revision = "a1f3c9d2b7e4"
branch_labels = None
depends_on = None

PROTOCOLS = ("ssh", "openvpn", "ocserv", "ipsec")
BATCH = 1000


def _password(users_table, dialect: str, protocol: str):
    """SQL expression for the stored password of one protocol (NULL when absent)."""
    settings = users_table.c.proxy_settings
    if dialect == "postgresql":
        from sqlalchemy.dialects.postgresql import JSONB

        return sa.func.jsonb_extract_path_text(sa.cast(settings, JSONB), protocol, "password")
    if dialect == "mysql":
        return sa.func.json_unquote(sa.func.json_extract(settings, f"$.{protocol}.password"))
    if dialect == "sqlite":
        return sa.func.json_extract(settings, f"$.{protocol}.password")
    raise RuntimeError(f"Unsupported database dialect: {dialect}")


def upgrade() -> None:
    """Give every user a stable, independent password for each new protocol.

    Existing non-empty passwords are kept. Users are processed in bounded batches; the
    passwords are generated here (24 random bytes, URL-safe) because the application would
    otherwise invent a different random value every time the settings are loaded.
    """
    bind = op.get_bind()
    dialect = bind.dialect.name
    users = sa.table("users", sa.column("id", sa.Integer), sa.column("proxy_settings", sa.JSON))
    missing = sa.or_(*[sa.or_(_password(users, dialect, p).is_(None), _password(users, dialect, p) == "") for p in PROTOCOLS])
    update = users.update().where(users.c.id == sa.bindparam("_id")).values(proxy_settings=sa.bindparam("_settings_value", type_=sa.JSON))

    last_id = 0
    while True:
        rows = bind.execute(sa.select(users.c.id, users.c.proxy_settings).where(users.c.id > last_id, missing).order_by(users.c.id).limit(BATCH)).fetchall()
        if not rows:
            break
        updates = []
        for user_id, settings in rows:
            last_id = user_id
            if isinstance(settings, str):
                settings = json.loads(settings)
            if not isinstance(settings, dict):
                settings = {}
            for protocol in PROTOCOLS:
                section = settings.get(protocol)
                if not isinstance(section, dict):
                    section = {}
                if not section.get("password"):
                    section["password"] = token_urlsafe(24)
                settings[protocol] = section
            updates.append({"_id": user_id, "_settings_value": settings})
        bind.execute(update, updates)


def downgrade() -> None:
    """Remove the new credential sections, leaving every other setting untouched."""
    bind = op.get_bind()
    dialect = bind.dialect.name
    users = sa.table("users", sa.column("id", sa.Integer), sa.column("proxy_settings", sa.JSON))
    settings = users.c.proxy_settings

    if dialect == "postgresql":
        from sqlalchemy.dialects.postgresql import JSONB

        expr = sa.cast(settings, JSONB)
        for protocol in PROTOCOLS:
            expr = expr.op("-")(protocol)
        bind.execute(users.update().values(proxy_settings=expr))
    elif dialect in ("mysql", "sqlite"):
        bind.execute(users.update().values(proxy_settings=sa.func.json_remove(settings, *[f"$.{p}" for p in PROTOCOLS])))
    else:
        raise RuntimeError(f"Unsupported database dialect: {dialect}")
