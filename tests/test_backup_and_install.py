import datetime
import shutil
import subprocess

import pytest
from sqlalchemy import insert, select
from sqlalchemy.ext.asyncio import create_async_engine

from app.db import models
from app.db.base import Base
from app.operation.backup import BackupError, create_backup, restore_backup
from app.operation.node_install import build_script, container_name, generate_certificate


async def test_backup_round_trip(tmp_path):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path}/db.sqlite3")
    table = models.CoreConfig.__table__
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
        await connection.execute(
            insert(table).values(
                name="core",
                config={"a": [1]},
                type="ssh",
                fallbacks_inbound_tags={"y"},
                exclude_inbound_tags={"x"},
                created_at=datetime.datetime.now(datetime.UTC),
            )
        )
    async with engine.connect() as connection:
        before = (await connection.execute(select(table))).all()

    backup = tmp_path / "b.pgbak"
    await create_backup(backup, engine)
    async with engine.begin() as connection:
        await connection.execute(table.delete())
    assert await restore_backup(backup, engine) >= 1
    async with engine.connect() as connection:
        assert (await connection.execute(select(table))).all() == before

    backup.write_bytes(backup.read_bytes()[:-20])
    with pytest.raises(BackupError):
        await restore_backup(backup, engine)
    async with engine.connect() as connection:
        assert (await connection.execute(select(table))).all() == before
    await engine.dispose()


def test_install_script_is_valid_shell():
    name = container_name("DE node; rm -rf /")
    assert set(name) <= set("abcdefghijklmnopqrstuvwxyz0123456789-")
    for port, archive in ((None, "/tmp/a.tar.gz"), (62050, None)):
        script = build_script(name, port, "img:1", archive)
        subprocess.run([shutil.which("sh"), "-n"], input=script, text=True, check=True)


def test_node_certificate_fits_database_column():
    certificate, key = generate_certificate("203.0.113.5")
    assert len(certificate) < 2048
    assert "PRIVATE KEY" in key


def test_long_core_version_fits_the_status_column():
    from app.db.crud.node import _fit_version

    assert len(_fit_version("sshvpn 1.0 (golang.org/x/crypto/ssh)")) == 32
    assert _fit_version(None) == ""


async def test_failed_connection_is_shown_on_the_node(monkeypatch):
    from app.db.models import NodeStatus
    from app.operation import node as operation

    written = []

    class Database:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def commit(self):
            written.append("commit")

    async def update(db, updates):
        written.extend(updates)

    monkeypatch.setattr(operation, "GetDB", Database)
    monkeypatch.setattr(operation, "bulk_update_node_status", update)
    await operation.NodeOperation._mark_connection_failed(7, RuntimeError("no SSH backend"))
    assert written[0]["status"] == NodeStatus.error
    assert "no SSH backend" in written[0]["message"] and written[-1] == "commit"
