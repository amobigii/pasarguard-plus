"""Database backup and restore that works the same on SQLite, PostgreSQL and MySQL.

A backup is gzipped JSON lines: a header with the schema revision, one line per row, then an end marker.
"""

import base64
import datetime
import gzip
import json
from decimal import Decimal
from enum import Enum
from pathlib import Path

from sqlalchemy import delete, func, insert, select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db import models  # noqa: F401  (registers every table)
from app.db.base import Base, engine as default_engine

FORMAT = "pasarguard-backup-v1"
BATCH = 500


class BackupError(ValueError):
    pass


def _encode(value):
    if isinstance(value, datetime.datetime):
        return {"$dt": value.isoformat()}
    if isinstance(value, datetime.date):
        return {"$d": value.isoformat()}
    if isinstance(value, datetime.time):
        return {"$t": value.isoformat()}
    if isinstance(value, (bytes, memoryview)):
        return {"$b": base64.b64encode(bytes(value)).decode()}
    if isinstance(value, Decimal):
        return {"$n": str(value)}
    if isinstance(value, (set, frozenset)):
        return {"$s": sorted(value)}
    if isinstance(value, Enum):  # SQLAlchemy stores and accepts the member name
        return value.name
    raise TypeError(f"cannot back up a {type(value).__name__}")


_DECODERS = {
    "$dt": datetime.datetime.fromisoformat,
    "$d": datetime.date.fromisoformat,
    "$t": datetime.time.fromisoformat,
    "$b": base64.b64decode,
    "$n": Decimal,
    "$s": set,
}


def _decode(obj: dict):
    if len(obj) == 1:
        key, value = next(iter(obj.items()))
        if key in _DECODERS:
            return _DECODERS[key](value)
    return obj


async def _revision(connection) -> str:
    try:
        return (await connection.execute(text("SELECT version_num FROM alembic_version"))).scalar() or ""
    except Exception:
        return ""


async def create_backup(path: Path, engine: AsyncEngine = default_engine) -> None:
    options = {}
    if engine.dialect.name != "sqlite":
        options["isolation_level"] = "REPEATABLE READ"  # one consistent snapshot
    async with engine.connect() as connection:
        revision = await _revision(connection)
        await connection.rollback()
        if options:
            connection = await connection.execution_options(**options)
        with gzip.open(path, "wt", encoding="utf-8") as file:
            file.write(json.dumps({"format": FORMAT, "revision": revision}) + "\n")
            for table in Base.metadata.sorted_tables:
                order = list(table.primary_key.columns)
                result = await connection.stream(select(table).order_by(*order))
                async for row in result.mappings():
                    file.write(json.dumps({"t": table.name, "r": dict(row)}, default=_encode) + "\n")
            file.write('{"end": true}\n')


def _read(path: Path):
    with gzip.open(path, "rt", encoding="utf-8") as file:
        for line in file:
            yield json.loads(line, object_hook=_decode)


def _validate(path: Path) -> str:
    """Read the whole file before anything is deleted. Returns the schema revision."""
    try:
        lines = _read(path)
        header = next(lines)
        if header.get("format") != FORMAT:
            raise BackupError("This is not a PasarGuard backup")
        last = None
        for last in lines:
            if "t" in last and last["t"] not in Base.metadata.tables:
                raise BackupError(f"Unknown table in backup: {last['t']}")
        if last != {"end": True}:
            raise BackupError("The backup file is incomplete")
        return header.get("revision", "")
    except BackupError:
        raise
    except Exception as exc:
        raise BackupError("The backup file is damaged") from exc


async def restore_backup(path: Path, engine: AsyncEngine = default_engine) -> int:
    """Replace all data with the backup in one transaction. Returns the number of rows."""
    revision = _validate(path)
    tables = Base.metadata.sorted_tables
    count = 0
    async with engine.begin() as connection:
        current = await _revision(connection)
        if revision != current:
            raise BackupError(f"Backup schema {revision or '?'} differs from this panel ({current or '?'})")
        for table in reversed(tables):
            await connection.execute(delete(table))

        name, rows = None, []

        async def flush():
            if rows:
                await connection.execute(insert(Base.metadata.tables[name]), rows)
                rows.clear()

        for line in _read(path):
            if "t" not in line:
                continue
            if line["t"] != name or len(rows) >= BATCH:
                await flush()
                name = line["t"]
            rows.append(line["r"])
            count += 1
        await flush()

        if engine.dialect.name == "postgresql":  # explicit ids do not advance sequences
            for table in tables:
                column = table.autoincrement_column
                if column is None:
                    continue
                sequence = (
                    await connection.execute(
                        text("SELECT pg_get_serial_sequence(:t, :c)"), {"t": table.name, "c": column.name}
                    )
                ).scalar()
                if sequence:
                    top = (await connection.execute(select(func.max(column)))).scalar() or 0
                    await connection.execute(
                        text("SELECT setval(:s, :v, :called)"), {"s": sequence, "v": max(top, 1), "called": top > 0}
                    )
    return count
