"""Export the data in a shape the original PasarGuard understands.

The result is an SQLite database at the last schema revision both projects share; the original panel
upgrades it from there with its own migrations. What only this project has is left out.
"""

import asyncio
import json
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import column, delete, insert, inspect, select, table
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.db import models  # noqa: F401  (registers every table)
from app.db.base import Base, engine as current_engine

SHARED_REVISION = "1a2b3c4d5e6f"
OWN_CORES = {"ssh", "openvpn", "ocserv", "ipsec"}


def upgrade_database(url: str, revision: str) -> None:
    root = Path(__file__).resolve().parents[2]
    config = Config(str(root / "alembic.ini"))
    config.set_main_option("script_location", str(root / "app" / "db" / "migrations"))
    config.set_main_option("sqlalchemy.url", url)
    command.upgrade(config, revision)


def _core_type(value) -> str:
    return getattr(value, "value", value) or ""


async def _copy(source: AsyncEngine, target: AsyncEngine) -> None:
    async with source.connect() as reader, target.begin() as writer:
        existing = await writer.run_sync(
            lambda c: {
                name: {col["name"] for col in inspect(c).get_columns(name)} for name in inspect(c).get_table_names()
            }
        )
        rows = {
            t.name: [dict(r) for r in (await reader.execute(select(t))).mappings()]
            for t in Base.metadata.sorted_tables
            if t.name in existing
        }

        own = [r for r in rows.get("core_configs", []) if _core_type(r.get("type")) in OWN_CORES]
        own_ids = {r["id"] for r in own}
        tags = set()
        for core in own:
            config = core.get("config") or {}
            config = json.loads(config) if isinstance(config, str) else config
            tags.add(config.get("tag"))
        rows["core_configs"] = [r for r in rows.get("core_configs", []) if r["id"] not in own_ids]
        for node in rows.get("nodes", []):
            if node.get("core_config_id") in own_ids:
                node["core_config_id"] = None
        gone = {r["id"] for r in rows.get("inbounds", []) if r.get("tag") in tags}
        rows["inbounds"] = [r for r in rows.get("inbounds", []) if r["id"] not in gone]
        rows["hosts"] = [r for r in rows.get("hosts", []) if r.get("inbound_tag") not in tags]
        for name, items in rows.items():
            if "inbound_id" in existing[name]:
                rows[name] = [r for r in items if r.get("inbound_id") not in gone]
            for row in rows[name]:
                for key in ("proxy_settings", "extra_settings"):
                    if isinstance(row.get(key), dict):
                        row[key] = {k: v for k, v in row[key].items() if k not in OWN_CORES}

        ordered = [t for t in Base.metadata.sorted_tables if t.name in rows]
        for t in reversed(ordered):
            await writer.execute(delete(table(t.name)))
        for t in ordered:
            names = [c.name for c in t.columns if c.name in existing[t.name]]
            target_table = table(t.name, *[column(n, t.c[n].type) for n in names])
            data = [{n: row[n] for n in names} for row in rows[t.name]]
            for start in range(0, len(data), 500):
                await writer.execute(insert(target_table), data[start : start + 500])


async def export_original(path: Path, source: AsyncEngine = current_engine) -> None:
    path.unlink(missing_ok=True)
    url = f"sqlite+aiosqlite:///{path.resolve()}"
    # alembic starts its own event loop, so it runs in a thread
    await asyncio.to_thread(upgrade_database, url, SHARED_REVISION)
    target = create_async_engine(url)
    try:
        await _copy(source, target)
    finally:
        await target.dispose()
