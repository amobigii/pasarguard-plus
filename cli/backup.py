"""Database backup and restore from the command line."""

from pathlib import Path

from app.operation.backup import create_backup, restore_backup


async def create_backup_file(path: str) -> None:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_name(target.name + ".part")
    partial.touch(mode=0o600)  # the backup holds every secret
    try:
        await create_backup(partial)
        partial.replace(target)
    finally:
        partial.unlink(missing_ok=True)


async def restore_backup_file(path: str) -> int:
    return await restore_backup(Path(path))
