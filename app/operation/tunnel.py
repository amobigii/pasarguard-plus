"""Create smartgre tunnels between two managed servers over SSH.

The panel writes the same files `sgre` manages (/etc/smartgre/tunnels/NAME.*), so both stay usable.
"""

import os
import shlex
from pathlib import Path

from sqlalchemy import select

from app.db import GetDB
from app.db.models import ManagedServer, Tunnel
from app.models.server import Job, TunnelCreate, TunnelSide, TunnelStatus, require_ipv4
from app.operation import jobs, net_tuning, tunnel_crypto
from app.operation.server import connect, get_server
from app.operation.ssh import Remote

SOURCE = Path(os.getenv("PG_SMARTGRE_SOURCE", Path(__file__).parents[2] / "tunnel" / "smartgre.tar.gz"))
FIRST_NUMBER = 100  # leave the lower numbers to tunnels made by hand with sgre
# numbers and ports of tunnels still being deployed
_pending: dict[str, Tunnel] = {}


def _interface(name: str) -> str:
    return f"sg-{name}"


def config_text(tunnel: Tunnel, gateway: ManagedServer, exit_: ManagedServer, role: str) -> str:
    """The .conf file of one side. Every value was validated: the file is sourced by sgre."""
    is_gateway = role == "gateway"
    local, peer = (gateway, exit_) if is_gateway else (exit_, gateway)
    number = tunnel.number
    values = {
        "ROLE": role,
        "TUN_IF": _interface(tunnel.name),
        "TUN_ADDR": f"10.99.{number}.{1 if is_gateway else 2}/30",
        "PEER_TUN": f"10.99.{number}.{2 if is_gateway else 1}",
        "LOCAL4": require_ipv4(local.address),
        "LOCAL6": local.address_v6,
        "PEER4": require_ipv4(peer.address),
        "PEER6": peer.address_v6,
        "PORT": str(33675 + number),
        "PATHS": tunnel.paths,
        "SPLIT": "flow",
        "MODE": "auto",
        "MTU": str(tunnel.mtu),
        "EXTRA_ARGS": "--hi 10 --window 100",
        "PUBLIC_IP": require_ipv4(gateway.address) if is_gateway else "",
        "FW_ACCEPT": "auto",
        "SERVICE_PORTS": ",".join(str(f["target_port"]) for f in tunnel.forwards),
    }
    return "".join(f'{key}="{value}"\n' for key, value in values.items())


def forwards_text(tunnel: Tunnel) -> str:
    if tunnel.protection in (None, "none"):
        target = f"10.99.{tunnel.number}.2"
    else:  # through the encrypted inner link
        target = tunnel_crypto.inner_address(tunnel.number, "exit")
    return "".join(
        f"pg{index}\t{f['protocol']}\t{f['listen_port']}\t{target}\t{f['target_port']}\t1\n"
        for index, f in enumerate(tunnel.forwards, 1)
    )


def apply_script(
    tunnel: Tunnel,
    gateway: ManagedServer,
    exit_: ManagedServer,
    role: str,
    archive: str,
    material: dict | None = None,
) -> str:
    protection = tunnel.protection or "none"
    if material is None:
        material = tunnel_crypto.generate(protection)
    inner = tunnel_crypto.apply_script(protection, tunnel.name, tunnel.number, tunnel.mtu, role, material)
    base = f"/etc/smartgre/tunnels/{tunnel.name}"
    listen = ""
    if role == "gateway":
        ports = " ".join(str(f["listen_port"]) for f in tunnel.forwards)
        listen = f"""for p in {ports}; do
  if [ -n "$(ss -Hltn "sport = :$p")" ]; then echo "Port $p is already used on the gateway"; exit 1; fi
done"""
    return f"""set -eu
exec 2>&1
work=$(mktemp -d)
trap 'rm -rf "$work" {shlex.quote(archive)}' EXIT
if [ -f {base}.conf ] && ! grep -qs '^TUN_ADDR="10.99.{tunnel.number}.' {base}.conf; then
  echo "A different tunnel named {tunnel.name} already exists on this server"; exit 1
fi
{listen}
tar xzf {shlex.quote(archive)} -C "$work"
bash "$work/install.sh" </dev/null
mkdir -p /etc/smartgre/tunnels
cat >{base}.conf <<'CONF'
{config_text(tunnel, gateway, exit_, role)}CONF
cat >{base}.forwards.tsv <<'FORWARDS'
{forwards_text(tunnel) if role == "gateway" else ""}FORWARDS
chmod 600 {base}.conf {base}.forwards.tsv
printf 'net.ipv4.ip_forward=1\\nnet.ipv4.conf.all.rp_filter=2\\nnet.ipv4.conf.default.rp_filter=2\\n' >/etc/sysctl.d/99-smartgre.conf
sysctl -q -p /etc/sysctl.d/99-smartgre.conf || true
{net_tuning.SCRIPT}sgre --yes regen
systemctl daemon-reload
sgre --yes -t {tunnel.name} restart
{"systemctl enable smartgre-fw >/dev/null 2>&1; sgre --yes fw apply" if role == "gateway" else ""}
systemctl is-active --quiet smartgre@{tunnel.name}
{inner}"""


def remove_script(name: str, number: int) -> str:
    """Remove this tunnel only: one of the same name with another number was made by hand and stays."""
    conf = f"/etc/smartgre/tunnels/{name}.conf"
    return (
        f"""if [ -f {conf} ] && ! grep -qs '^TUN_ADDR="10.99.{number}.' {conf}; then exit 0; fi\n"""
        + tunnel_crypto.remove_script(name)
        + f"if [ -f {conf} ]; then sgre --yes remove {name}; fi"
    )


async def _apply(server: ManagedServer, script_for_archive) -> None:
    async with connect(server) as remote:
        remote: Remote
        archive = f"/tmp/smartgre-{os.urandom(8).hex()}.tar.gz"
        await remote.upload(archive, SOURCE.read_bytes())
        await remote.run(script_for_archive(archive))


async def _remove_from(server: ManagedServer, tunnel: Tunnel) -> None:
    async with connect(server) as remote:
        await remote.run(remove_script(tunnel.name, tunnel.number))


async def _servers(db, tunnel: Tunnel) -> tuple[ManagedServer, ManagedServer]:
    return await get_server(db, tunnel.gateway_server_id), await get_server(db, tunnel.exit_server_id)


async def list_tunnels(db) -> list[Tunnel]:
    return list((await db.execute(select(Tunnel).order_by(Tunnel.id))).scalars().all())


async def get_tunnel(db, tunnel_id: int) -> Tunnel:
    tunnel = await db.get(Tunnel, tunnel_id)
    if tunnel is None:
        raise LookupError("Tunnel not found")
    return tunnel


async def create_tunnel(db, request: TunnelCreate) -> Job:
    """Validate now, set the servers up in the background and save the tunnel when both sides run."""
    gateway = await get_server(db, request.gateway_server_id)
    exit_ = await get_server(db, request.exit_server_id)
    for server in (gateway, exit_):
        if not server.role_tunnel:
            raise ValueError(f'Server "{server.name}" does not have the tunnel role')
        try:
            require_ipv4(server.address)
        except ValueError as exc:
            raise ValueError(f'Server "{server.name}" needs an IPv4 address, not a domain') from exc
        if request.ipv6 and not server.address_v6:
            raise ValueError(f'Server "{server.name}" has no IPv6 address')

    existing = [*await list_tunnels(db), *_pending.values()]
    if any(t.name == request.name for t in existing):
        raise ValueError("A tunnel with this name already exists")
    taken = {
        (f["listen_port"], p)
        for t in existing
        if t.gateway_server_id == gateway.id
        for f in t.forwards
        for p in ("tcp", "udp")
        if f["protocol"] in (p, "both")
    }
    for forward in request.forwards:
        if forward.listen_port == gateway.ssh_port:
            raise ValueError("The SSH port of the gateway cannot be forwarded")
        if any((forward.listen_port, p) in taken for p in ("tcp", "udp") if forward.protocol in (p, "both")):
            raise ValueError(f"Port {forward.listen_port} is already used by another tunnel")

    used = {t.number for t in existing}
    number = next((n for n in range(FIRST_NUMBER, 250) if n not in used), None)
    if number is None:
        raise ValueError("No tunnel numbers left")

    tunnel = Tunnel(
        name=request.name,
        gateway_server_id=gateway.id,
        exit_server_id=exit_.id,
        number=number,
        paths=request.paths,
        forwards=[f.model_dump() for f in request.forwards],
        mtu=request.mtu,
        protection=request.protection,
    )
    _pending[tunnel.name] = tunnel

    async def work(job: Job):
        try:
            async with GetDB() as session:
                both = await _servers(session, tunnel)
                jobs.add_line(job, "Setting up both servers")
                await deploy(tunnel, *both)
                session.add(tunnel)
                await session.commit()
        finally:
            _pending.pop(tunnel.name, None)

    return jobs.start(f"tunnel {tunnel.name}", work)


async def deploy(tunnel: Tunnel, gateway: ManagedServer, exit_: ManagedServer) -> None:
    """Set up the exit side first; undo both if either fails."""
    material = tunnel_crypto.generate(tunnel.protection or "none")  # both sides need keys of the same set
    try:
        for server, role in ((exit_, "exit"), (gateway, "gateway")):
            await _apply(
                server, lambda archive, role=role: apply_script(tunnel, gateway, exit_, role, archive, material)
            )
    except Exception:
        for server in (gateway, exit_):
            try:
                await _remove_from(server, tunnel)
            except Exception:  # the first error is the one to report
                pass
        raise


async def redeploy(db, tunnel_id: int) -> None:
    tunnel = await get_tunnel(db, tunnel_id)
    gateway, exit_ = await _servers(db, tunnel)
    for server, role in ((exit_, "exit"), (gateway, "gateway")):
        # the gateway ports are ours already, so restart through sgre instead of installing again
        script = f"set -e\nsgre --yes -t {tunnel.name} restart\n"
        if role == "gateway":
            script += "sgre --yes fw apply\n"
        if tunnel.protection != "none":
            unit = "wg-quick" if tunnel.protection == "wireguard" else "openvpn"
            script += f"systemctl restart {unit}@{tunnel_crypto.interface(tunnel.name)}\n"
        async with connect(server) as remote:
            await remote.run(script)


async def remove_tunnel(db, tunnel_id: int, force: bool = False) -> None:
    tunnel = await get_tunnel(db, tunnel_id)
    for server in await _servers(db, tunnel):
        try:
            await _remove_from(server, tunnel)
        except Exception:
            if not force:
                raise
    await db.delete(tunnel)
    await db.commit()


async def _side(server: ManagedServer, name: str) -> TunnelSide:
    try:
        async with connect(server) as remote:
            output = await remote.run(
                f"systemctl is-active smartgre@{name} || true; cat /run/smartgre/{name}.status 2>/dev/null || true"
            )
    except Exception as exc:
        return TunnelSide(reachable=False, error=str(exc)[:200])
    return TunnelSide(
        reachable=True,
        running=bool(output) and output[0] == "active",
        paths=[line[len("path=") :] for line in output if line.startswith("path=")],
    )


async def tunnel_status(db, tunnel_id: int) -> TunnelStatus:
    tunnel = await get_tunnel(db, tunnel_id)
    gateway, exit_ = await _servers(db, tunnel)
    return TunnelStatus(gateway=await _side(gateway, tunnel.name), exit=await _side(exit_, tunnel.name))
