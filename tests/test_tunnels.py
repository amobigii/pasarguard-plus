import shutil
import subprocess

import pytest
from pydantic import ValidationError

from app.db.models import ManagedServer, Tunnel
from app.models.server import TunnelCreate
from app.operation import secrets_box
from app.operation.tunnel import apply_script


def request(**changes):
    values = {
        "name": "de1",
        "gateway_server_id": 1,
        "exit_server_id": 2,
        "forwards": [{"listen_port": 443, "target_port": 8443}],
    }
    return TunnelCreate(**{**values, **changes})


def test_paths_follow_the_ticks():
    assert request().paths == "v4gre,v4udp"
    assert request(ipv6=True, tcp=True, gre=False).paths == "v4udp,v4tcp,v6udp,v6tcp"
    for bad in ({"ipv4": False}, {"gre": False, "udp": False}, {"name": "x; rm"}, {"exit_server_id": 1}):
        with pytest.raises(ValidationError):
            request(**bad)


def test_both_scripts_are_valid_shell():
    server = ManagedServer(name="a", address="192.0.2.1", ssh_username="root", ssh_password="x", host_key="k")
    tunnel = Tunnel(
        name="de1",
        gateway_server_id=1,
        exit_server_id=2,
        number=100,
        paths="v4udp",
        forwards=[{"listen_port": 443, "target_port": 8443, "protocol": "both"}],
    )
    for role in ("gateway", "exit"):
        script = apply_script(tunnel, server, server, role, "/tmp/a.tar.gz")
        subprocess.run([shutil.which("sh"), "-n"], input=script, text=True, check=True)
        assert f'ROLE="{role}"' in script
    assert "pg1\tboth\t443\t10.99.100.2\t8443\t1" in apply_script(tunnel, server, server, "gateway", "/tmp/a")


def test_password_is_encrypted(tmp_path, monkeypatch):
    monkeypatch.setenv("PG_STATE_DIR", str(tmp_path))
    stored = secrets_box.encrypt("hunter2")
    assert "hunter2" not in stored and secrets_box.decrypt(stored) == "hunter2"
    assert (tmp_path / "secret.key").stat().st_mode & 0o777 == 0o600


def test_protected_tunnel_forwards_through_the_inner_link():
    from app.operation import tunnel_crypto

    server = ManagedServer(name="a", address="192.0.2.1", ssh_username="root", ssh_password="x", host_key="k")
    for protection in ("wireguard", "openvpn"):
        tunnel = Tunnel(
            name="de1",
            gateway_server_id=1,
            exit_server_id=2,
            number=100,
            paths="v4udp",
            protection=protection,
            forwards=[{"listen_port": 443, "target_port": 8443, "protocol": "tcp"}],
        )
        material = tunnel_crypto.generate(protection)
        for role in ("gateway", "exit"):
            script = apply_script(tunnel, server, server, role, "/tmp/a", material)
            subprocess.run([shutil.which("sh"), "-n"], input=script, text=True, check=True)
        assert "10.98.100.2\t8443" in apply_script(tunnel, server, server, "gateway", "/tmp/a", material)


def test_monitor_parses_a_probe_and_alerts_once():
    from app.operation import tunnel_monitor

    sample, rx, tx = tunnel_monitor.parse_probe(
        [
            "active=active",
            "path=v4udp up",
            "5 packets transmitted, 5 received, 0% packet loss, time 800ms",
            "rtt min/avg/max/mdev = 80.1/85.4/90.0/1.0 ms",
            "rx=1000",
            "tx=2000",
        ]
    )
    assert sample.up and sample.latency_ms == 85.4 and (rx, tx) == (1000, 2000)
    assert not tunnel_monitor.parse_probe(["active=failed"])[0].up
    changes = [tunnel_monitor.state_change(999, up) for up in (False, False, False, True, True)]
    assert changes == ["", "down", "", "up", ""]
