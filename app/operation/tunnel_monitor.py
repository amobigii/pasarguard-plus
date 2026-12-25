"""Watch tunnels: latency, loss and traffic of each one, with a Telegram message when one goes down or recovers.

History is kept in memory (the last two hours at one sample a minute).
"""

import asyncio
import datetime
import re
from collections import deque

from app.db import GetDB
from app.db.models import ManagedServer, Tunnel
from app.models.server import TunnelSample
from app.operation import tunnel_crypto
from app.operation.server import connect, get_server
from app.operation.telegram_backup import load_state
from app.operation.tunnel import list_tunnels
from app.settings import telegram_settings
from app.utils.logger import get_logger

logger = get_logger("tunnel-monitor")
_history: dict[int, deque[TunnelSample]] = {}
_counters: dict[int, tuple[datetime.datetime, int, int]] = {}
_down: set[int] = set()
_strikes: dict[int, int] = {}


def history(tunnel_id: int) -> list[TunnelSample]:
    return list(_history.get(tunnel_id, ()))


def probe_script(tunnel: Tunnel) -> str:
    """Run on the gateway. Pings through the whole tunnel, including its encryption."""
    name = tunnel.name
    if tunnel.protection == "none":
        peer = f"10.99.{tunnel.number}.2"
    else:
        peer = tunnel_crypto.inner_address(tunnel.number, "exit")
    return f"""echo "active=$(systemctl is-active smartgre@{name} 2>/dev/null)"
cat /run/smartgre/{name}.status 2>/dev/null || true
ping -q -c 5 -i 0.2 -W 1 {peer} 2>/dev/null || true
echo "rx=$(cat /sys/class/net/sg-{name}/statistics/rx_bytes 2>/dev/null)"
echo "tx=$(cat /sys/class/net/sg-{name}/statistics/tx_bytes 2>/dev/null)"
"""


def parse_probe(output: list[str]) -> tuple[TunnelSample, int, int]:
    text = "\n".join(output)
    loss = re.search(r"([\d.]+)% packet loss", text)
    latency = re.search(r"= [\d.]+/([\d.]+)/", text)
    paths = [line for line in output if line.startswith("path=")]
    counters = {key: int(value) for key, value in re.findall(r"^(rx|tx)=(\d+)$", text, re.MULTILINE)}
    loss_value = float(loss.group(1)) if loss else 100.0
    sample = TunnelSample(
        time=datetime.datetime.now(datetime.UTC),
        up="active=active" in output and loss_value < 100,
        loss=loss_value,
        latency_ms=float(latency.group(1)) if latency else None,
        paths=[line[len("path=") :] for line in paths],
    )
    return sample, counters.get("rx", 0), counters.get("tx", 0)


def record(tunnel_id: int, sample: TunnelSample, rx: int, tx: int) -> None:
    previous = _counters.get(tunnel_id)
    if previous:
        seconds = max((sample.time - previous[0]).total_seconds(), 1)
        # counters restart with the interface
        sample.rx_bytes_per_second = max(rx - previous[1], 0) / seconds
        sample.tx_bytes_per_second = max(tx - previous[2], 0) / seconds
    _counters[tunnel_id] = (sample.time, rx, tx)
    _history.setdefault(tunnel_id, deque(maxlen=120)).append(sample)


def state_change(tunnel_id: int, up: bool) -> str:
    """ "down" after two bad samples in a row, "up" when it recovers, otherwise empty."""
    if up:
        _strikes.pop(tunnel_id, None)
        if tunnel_id in _down:
            _down.discard(tunnel_id)
            return "up"
        return ""
    _strikes[tunnel_id] = _strikes.get(tunnel_id, 0) + 1
    if _strikes[tunnel_id] >= 2 and tunnel_id not in _down:
        _down.add(tunnel_id)
        return "down"
    return ""


async def _alert(text: str) -> None:
    chat_id = load_state().chat_id
    settings = await telegram_settings()
    if not (chat_id and settings.token):
        return
    from aiogram import Bot  # loaded on first use: aiogram is large

    from app.telegram.session import NativeTLSAiohttpSession

    bot = Bot(token=settings.token, session=NativeTLSAiohttpSession(proxy=settings.proxy_url))
    try:
        await bot.send_message(chat_id, text)
    finally:
        await bot.session.close()


async def _probe(tunnel: Tunnel, gateway: ManagedServer) -> None:
    try:
        async with asyncio.timeout(40), connect(gateway) as remote:
            sample, rx, tx = parse_probe(await remote.run(probe_script(tunnel)))
    except Exception as exc:
        logger.warning(f'Tunnel "{tunnel.name}": cannot check the gateway: {type(exc).__name__}')
        sample, rx, tx = TunnelSample(time=datetime.datetime.now(datetime.UTC), up=False, loss=100), 0, 0
    record(tunnel.id, sample, rx, tx)
    if change := state_change(tunnel.id, sample.up):
        icon = "🔴" if change == "down" else "🟢"
        try:
            await _alert(f"{icon} PasarGuard tunnel {tunnel.name} is {change}")
        except Exception as exc:  # the alert must not stop monitoring
            logger.warning(f"Tunnel alert was not sent: {type(exc).__name__}")


async def check_tunnels() -> None:
    async with GetDB() as db:
        work = [(tunnel, await get_server(db, tunnel.gateway_server_id)) for tunnel in await list_tunnels(db)]
    for gone in set(_history) - {tunnel.id for tunnel, _ in work}:
        for store in (_history, _counters, _strikes):
            store.pop(gone, None)
        _down.discard(gone)
    limit = asyncio.Semaphore(4)

    async def run(tunnel, gateway):
        async with limit:
            await _probe(tunnel, gateway)

    await asyncio.gather(*(run(*item) for item in work))
