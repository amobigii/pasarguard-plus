"""Panel updates started from the dashboard.

The panel cannot rebuild its own container, so it only drops a request in its data directory.
A timer on the host (see scripts/pasarguard.sh) installs the latest release.
"""

import time
from pathlib import Path

from pydantic import BaseModel

from app.operation.state_dir import state_dir

QUEUE_TIMEOUT = 600
ALIVE_TIMEOUT = 180


class UpdateStatus(BaseModel):
    enabled: bool
    alive: bool = True  # False: nothing on the host has looked for requests lately
    status: str = ""  # "", "queued", "running", "success" or "failed"
    log: str = ""

def update_dir() -> Path:
    return state_dir() / "update"


def _read(path: Path, limit: int = 8000) -> str:
    try:
        with path.open("rb") as file:
            file.seek(max(path.stat().st_size - limit, 0))
            return file.read().decode(errors="replace")
    except OSError:
        return ""


def _age(path: Path) -> float | None:
    try:
        return time.time() - path.stat().st_mtime
    except OSError:
        return None


def get_status() -> UpdateStatus:
    directory = update_dir()
    request = directory / "request-latest"
    status = _read(directory / "status").strip()
    queued_for = _age(request)
    if queued_for is not None:
        if queued_for > QUEUE_TIMEOUT:
            request.unlink(missing_ok=True)
            (directory / "status").write_text("failed")
            status = "failed"
        else:
            status = "queued"
    beat = _age(directory / "alive")
    return UpdateStatus(
        enabled=(directory / "enabled").exists(),
        # no heartbeat while an update runs, the updater is busy
        alive=status == "running" or (beat is not None and beat < ALIVE_TIMEOUT),
        status=status,
        log=_read(directory / "log"),
    )


def queue_latest() -> None:
    """Ask the host to install the latest release. The request carries no data the host would run."""
    directory = update_dir()
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "request-latest").touch()
