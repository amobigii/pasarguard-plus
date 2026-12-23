from app import scheduler
from app.operation.telegram_backup import send_if_due
from config import runtime_settings

if runtime_settings.role.runs_scheduler:
    scheduler.add_job(
        send_if_due,
        "interval",
        minutes=5,
        max_instances=1,
        coalesce=True,
        id="telegram_backup",
        replace_existing=True,
    )
