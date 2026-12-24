"""Telegram bot entry points.

aiogram and its models take well over 100 MB of memory, so the bot (``manager.py``) is only imported
once a bot is enabled in the settings.
"""

import sys

from app import on_shutdown, on_startup
from app.settings import telegram_settings


def _manager():
    module = sys.modules.get(f"{__name__}.manager")
    return module.telegram_bot_manager if module else None


def get_bot():
    manager = _manager()
    return manager.get_bot() if manager else None


def get_dispatcher():
    manager = _manager()
    return manager.get_dispatcher() if manager else None


async def sync_telegram_bot(force: bool = False):
    """Apply the current settings; loads the bot only when it is needed."""
    if _manager() is None:
        settings = await telegram_settings()
        if not (settings and settings.enable):
            return
    from .manager import telegram_bot_manager

    await telegram_bot_manager.sync_from_settings(force=force)


async def startup_telegram_bot():
    await sync_telegram_bot(force=True)


async def shutdown_telegram_bot():
    if manager := _manager():
        await manager.shutdown()


on_startup(startup_telegram_bot)
on_shutdown(shutdown_telegram_bot)
