import datetime
import os
import tempfile
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from app.models.admin import AdminDetails
from app.operation import telegram_backup, web_update
from app.operation.backup import BackupError, create_backup, restore_backup
from app.operation.telegram_backup import TelegramBackupSettings, TelegramBackupState
from app.operation.web_update import UpdateStatus
from app.utils import responses
from app.utils.logger import get_logger

from .authentication import require_owner

logger = get_logger("maintenance")
router = APIRouter(tags=["Maintenance"], prefix="/api", responses={401: responses._401, 403: responses._403})
MAX_UPLOAD = 2 * 1024**3


def _temporary_file() -> Path:
    handle, name = tempfile.mkstemp(suffix=".pgbak")
    os.close(handle)
    return Path(name)


async def _receive(request: Request, path: Path) -> None:
    size = 0
    with path.open("wb") as file:
        async for chunk in request.stream():
            size += len(chunk)
            if size > MAX_UPLOAD:
                raise HTTPException(status_code=413, detail="File is too large")
            file.write(chunk)


@router.get("/backup", response_class=FileResponse)
async def download_backup(admin: AdminDetails = Depends(require_owner)):
    """Download the whole database. The file contains every secret: keep it private."""
    path = _temporary_file()
    try:
        await create_backup(path)
    except BaseException:
        path.unlink(missing_ok=True)
        raise
    logger.info(f'Database backup downloaded by "{admin.username}"')
    stamp = datetime.datetime.now(datetime.UTC).strftime("%Y%m%d-%H%M%S")
    return FileResponse(
        path,
        media_type="application/gzip",
        filename=f"pasarguard-{stamp}.pgbak",
        background=BackgroundTask(path.unlink, missing_ok=True),
    )


@router.post("/backup/restore")
async def upload_backup(request: Request, admin: AdminDetails = Depends(require_owner)):
    """Replace the database with the backup sent as the raw request body. Restart the panel afterwards."""
    path = _temporary_file()
    try:
        await _receive(request, path)
        rows = await restore_backup(path)
    except BackupError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        path.unlink(missing_ok=True)
    logger.warning(f'Database restored from backup by "{admin.username}" ({rows} rows)')
    return {"rows": rows}


@router.get("/backup/telegram", response_model=TelegramBackupState)
async def get_telegram_backup(_: AdminDetails = Depends(require_owner)):
    return telegram_backup.load_state()


@router.put("/backup/telegram", response_model=TelegramBackupState)
async def set_telegram_backup(settings: TelegramBackupSettings, admin: AdminDetails = Depends(require_owner)):
    if settings.enabled and not settings.chat_id:
        raise HTTPException(status_code=400, detail="Chat id is required")
    state = telegram_backup.load_state().model_copy(update=settings.model_dump())
    telegram_backup.save_state(state)
    logger.warning(f'Telegram backup settings changed by "{admin.username}" (enabled={state.enabled})')
    return state


@router.post("/backup/telegram/send", response_model=TelegramBackupState)
async def send_telegram_backup(_: AdminDetails = Depends(require_owner)):
    state = await telegram_backup.send_and_record()
    if state.last_error:
        raise HTTPException(status_code=400, detail=state.last_error)
    return state


@router.get("/update", response_model=UpdateStatus)
async def update_status(_: AdminDetails = Depends(require_owner)):
    return web_update.get_status()


@router.post("/update", response_model=UpdateStatus, status_code=status.HTTP_202_ACCEPTED)
async def upload_update(request: Request, admin: AdminDetails = Depends(require_owner)):
    """Update the panel from the source zip sent as the raw request body."""
    current = web_update.get_status()
    if not current.upload_allowed:
        raise HTTPException(status_code=409, detail="Run `pasarguard web-updates upload` on the server first")
    if current.status in ("queued", "running"):
        raise HTTPException(status_code=409, detail="An update is already running")
    path = web_update.update_dir() / "upload.zip"
    try:
        await _receive(request, path)
        web_update.queue_update(path)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        path.unlink(missing_ok=True)
    logger.warning(f'Panel update uploaded by "{admin.username}"')
    return web_update.get_status()


@router.post("/update/latest", response_model=UpdateStatus, status_code=status.HTTP_202_ACCEPTED)
async def update_to_latest(admin: AdminDetails = Depends(require_owner)):
    current = web_update.get_status()
    if not current.enabled:
        raise HTTPException(status_code=409, detail="Run `pasarguard web-updates on` on the server first")
    if current.status in ("queued", "running"):
        raise HTTPException(status_code=409, detail="An update is already running")
    web_update.queue_latest()
    logger.warning(f'Panel update to the latest release started by "{admin.username}"')
    return web_update.get_status()
