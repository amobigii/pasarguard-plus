"""Small files the panel keeps next to its data (not in the database, so a restore leaves them alone)."""

import os
from pathlib import Path


def state_dir() -> Path:
    if configured := os.getenv("PG_STATE_DIR"):
        return Path(configured)
    shared = Path("/var/lib/pasarguard")
    return shared if shared.is_dir() else Path.cwd()


def write_private(path: Path, content: str | bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(path.name + ".part")
    partial.touch(mode=0o600)
    partial.write_bytes(content.encode() if isinstance(content, str) else content)
    partial.replace(path)
