from app import scheduler
from app.operation.tunnel_monitor import check_tunnels
from config import runtime_settings

if runtime_settings.role.runs_scheduler:
    scheduler.add_job(
        check_tunnels,
        "interval",
        seconds=60,
        max_instances=1,
        coalesce=True,
        id="tunnel_monitor",
        replace_existing=True,
    )
