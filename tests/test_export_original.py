import asyncio
import sqlite3
from datetime import UTC, datetime

from sqlalchemy import insert
from sqlalchemy.ext.asyncio import create_async_engine

from app.db.base import Base
from app.operation.original import SHARED_REVISION, export_original, upgrade_database


async def test_export_drops_what_the_original_does_not_have(tmp_path):
    url = f"sqlite+aiosqlite:///{tmp_path / 'source.db'}"
    await asyncio.to_thread(upgrade_database, url, "head")
    source = create_async_engine(url)
    admins = Base.metadata.tables["admins"]
    cores = Base.metadata.tables["core_configs"]
    async with source.begin() as connection:
        await connection.execute(insert(admins).values(username="boss", hashed_password="x", created_at=datetime.now(UTC)))
        for name, kind, tag in (("x", "xray", "in"), ("s", "ssh", "ssh-in")):
            await connection.execute(insert(cores).values(name=name, type=kind, config={"tag": tag}, created_at=datetime.now(UTC)))
    await export_original(tmp_path / "out.sqlite3", source)
    await source.dispose()
    database = sqlite3.connect(tmp_path / "out.sqlite3")
    assert database.execute("select version_num from alembic_version").fetchone() == (SHARED_REVISION,)
    assert database.execute("select username from admins").fetchall() == [("boss",)]
    assert [r[0] for r in database.execute("select name from core_configs")].count("s") == 0
    assert database.execute("select count(*) from core_configs where name='x'").fetchone() == (1,)
