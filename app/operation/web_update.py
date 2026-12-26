"""Panel updates started from the dashboard.

The panel cannot rebuild its own container, so it only drops the new source in its data directory.
A systemd unit on the host (enabled with `pasarguard web-updates on`) does the update.
"""

import zipfile
from pathlib import Path

from pydantic import BaseModel

from app.operation.state_dir import state_dir


class UpdateStatus(BaseModel):
    enabled: bool
    upload_allowed: bool = False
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


def get_status() -> UpdateStatus:
    directory = update_dir()
    queued = (directory / "request").exists() or (directory / "request-latest").exists()
    status = "queued" if queued else _read(directory / "status").strip()
    return UpdateStatus(
        enabled=(directory / "enabled").exists(),
        upload_allowed=(directory / "allow-upload").exists(),
        status=status,
        log=_read(directory / "log"),
    )


def queue_update(upload: Path) -> None:
    """Check the uploaded archive and hand it to the host."""
    try:
        with zipfile.ZipFile(upload) as archive:
            names = set(archive.namelist())
    except zipfile.BadZipFile as exc:
        raise ValueError("The file is not a zip archive") from exc
    roots = {name[: -len("main.py")] for name in names if name.endswith("main.py") and name.count("/") <= 1}
    if not any(root + "Dockerfile" in names and root + "scripts/pasarguard.sh" in names for root in roots):
        raise ValueError("This is not a PasarGuard panel source")
    directory = update_dir()
    upload.chmod(0o600)
    upload.replace(directory / "source.zip")
    (directory / "request").touch()


def queue_latest() -> None:
    """Ask the host to install the latest release. The request carries no data the host would run."""
    directory = update_dir()
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "request-latest").touch()
