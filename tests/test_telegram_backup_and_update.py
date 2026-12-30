import os
from types import SimpleNamespace

from app.operation import telegram_backup, web_update


async def test_telegram_backup_is_sent_when_due(tmp_path, monkeypatch):
    monkeypatch.setenv("PG_STATE_DIR", str(tmp_path))
    sent = []

    async def send(chat_id):
        sent.append(chat_id)
        if chat_id == "-1000":
            raise RuntimeError("cannot reach https://api.telegram.org/bot123:SECRET/sendDocument")

    monkeypatch.setattr(telegram_backup, "send_backup", send)
    await telegram_backup.send_if_due()
    assert sent == []

    telegram_backup.save_state(telegram_backup.TelegramBackupState(enabled=True, chat_id="-1000"))
    await telegram_backup.send_if_due()
    await telegram_backup.send_if_due()  # not due again, even after a failure
    assert sent == ["-1000"]
    assert "SECRET" not in telegram_backup.load_state().last_error
    assert (tmp_path / "telegram_backup.json").stat().st_mode & 0o777 == 0o600


async def test_backup_file_reaches_the_bot(monkeypatch):
    received = SimpleNamespace(size=0)

    class FakeBot:
        def __init__(self, **kwargs):
            self.session = SimpleNamespace(close=self.close)

        async def close(self):
            pass

        async def send_document(self, chat_id, document, **kwargs):
            received.path = document.path
            received.size = document.path.stat().st_size

    async def settings():
        return SimpleNamespace(token="1:x", proxy_url=None)

    async def backup(path):
        path.write_bytes(b"data")

    monkeypatch.setattr("aiogram.Bot", FakeBot)
    monkeypatch.setattr("app.telegram.session.NativeTLSAiohttpSession", lambda **kwargs: None)
    monkeypatch.setattr(telegram_backup, "telegram_settings", settings)
    monkeypatch.setattr(telegram_backup, "create_backup", backup)
    await telegram_backup.send_backup("-100123")
    assert received.size == 4 and not received.path.exists()


def test_update_request_expires_and_reports_dead_updater(tmp_path, monkeypatch):
    monkeypatch.setenv("PG_STATE_DIR", str(tmp_path))
    web_update.queue_latest()
    status = web_update.get_status()
    assert status.status == "queued" and not status.alive
    (tmp_path / "update" / "alive").touch()
    os.utime(tmp_path / "update" / "request-latest", (0, 0))
    status = web_update.get_status()
    assert status.status == "failed" and status.alive
