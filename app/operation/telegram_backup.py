"""Send database backups to a Telegram chat on a schedule."""

import datetime
import os
import tempfile
from pathlib import Path

from pydantic import BaseModel, Field, ValidationError

from app.operation.backup import create_backup
from app.operation.state_dir import state_dir, write_private
from app.settings import telegram_settings
from app.utils.logger import get_logger

logger = get_logger("telegram-backup")
TELEGRAM_FILE_LIMIT = 50 * 1024 * 1024


class TelegramBackupSettings(BaseModel):
    enabled: bool = False
    chat_id: str = Field(default="", pattern=r"^(|-?\d{3,20}|@[A-Za-z0-9_]{4,64})$")
    interval_hours: int = Field(default=24, ge=1, le=24 * 30)


class TelegramBackupState(TelegramBackupSettings):
    last_sent: datetime.datetime | None = None
    last_error: str = ""


def _file() -> Path:
    return state_dir() / "telegram_backup.json"


def load_state() -> TelegramBackupState:
    try:
        return TelegramBackupState.model_validate_json(_file().read_text())
    except OSError, ValidationError:
        return TelegramBackupState()


def save_state(state: TelegramBackupState) -> None:
    write_private(_file(), state.model_dump_json())


async def send_backup(chat_id: str) -> None:
    settings = await telegram_settings()
    if not settings.token:
        raise ValueError("Set the Telegram bot token in Settings > Telegram first")
    if not chat_id:
        raise ValueError("Chat id is empty")

    # loaded on first use: aiogram is large
    from aiogram import Bot
    from aiogram.types import FSInputFile

    from app.telegram.session import NativeTLSAiohttpSession

    handle, name = tempfile.mkstemp(suffix=".pgbak")
    os.close(handle)
    path = Path(name)
    try:
        await create_backup(path)
        if path.stat().st_size > TELEGRAM_FILE_LIMIT:
            raise ValueError("The backup is larger than Telegram's 50 MB limit")
        stamp = datetime.datetime.now(datetime.UTC).strftime("%Y%m%d-%H%M%S")
        bot = Bot(token=settings.token, session=NativeTLSAiohttpSession(proxy=settings.proxy_url))
        try:
            await bot.send_document(
                chat_id,
                FSInputFile(path, filename=f"pasarguard-{stamp}.pgbak"),
                caption="PasarGuard backup. It contains every secret: keep this chat private.",
                request_timeout=180,
            )
        finally:
            await bot.session.close()
    finally:
        path.unlink(missing_ok=True)


def _describe(error: Exception, token_hidden: str = "bot<token>") -> str:
    """Errors from the HTTP layer can quote the request URL, which holds the bot token."""
    text = str(error) or type(error).__name__
    return " ".join(token_hidden if part.startswith("http") else part for part in text.split())[:300]


async def send_and_record() -> TelegramBackupState:
    state = load_state()
    try:
        await send_backup(state.chat_id)
        error = ""
    except Exception as exc:
        error = _describe(exc)
        logger.warning(f"Telegram backup failed: {error}")
    state = load_state()  # keep settings changed while sending
    state.last_error = error
    state.last_sent = datetime.datetime.now(datetime.UTC)  # also after a failure: retry at the next interval
    save_state(state)
    return state


async def send_if_due() -> None:
    state = load_state()
    if not state.enabled:
        return
    wait = datetime.timedelta(hours=state.interval_hours)
    if state.last_sent is None or datetime.datetime.now(datetime.UTC) - state.last_sent >= wait:
        await send_and_record()
