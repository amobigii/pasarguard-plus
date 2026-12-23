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
