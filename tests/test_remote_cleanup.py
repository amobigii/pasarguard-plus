import re
import subprocess

from app.operation import node_install
from app.operation.tunnel import remove_script


def _run(script: str, tmp_path, commands: str) -> subprocess.CompletedProcess:
    """Run a server script with every system path inside tmp_path and the tools faked."""
    # one pass: tmp_path itself is usually under /tmp
    script = re.sub(r"(/etc|/var/lib|/tmp/)", lambda m: f"{tmp_path}{m[1]}", script)
    return subprocess.run(["sh", "-c", commands + script], check=False, capture_output=True, text=True)


def test_removing_a_tunnel_keeps_a_hand_made_one_of_the_same_name(tmp_path):
    folder = tmp_path / "etc/smartgre/tunnels"
    folder.mkdir(parents=True)
    (folder / "de.conf").write_text('TUN_ADDR="10.99.1.1/30"\n')
    fake = 'systemctl() { :; }; sgre() { echo removed; }; rm() { echo rm; }\n'

    assert _run(remove_script("de", 100), tmp_path, fake).stdout == ""
    assert "removed" in _run(remove_script("de", 1), tmp_path, fake).stdout


def test_failed_node_install_leaves_no_key_behind(tmp_path):
    (tmp_path / "tmp").mkdir()
    for suffix in ("cert", "key", "env"):
        (tmp_path / "tmp" / f"pg-node-a.{suffix}").write_text("secret")
    fake = 'docker() { case $1 in image|pull|build) return 1 ;; esac; }; curl() { return 1; }; systemctl() { :; }\n'

    result = _run(node_install.build_script("pg-node-a", None, "img:1", "/tmp/pg-node-a.tar.gz"), tmp_path, fake)

    assert result.returncode != 0
    assert not list((tmp_path / "tmp").glob("pg-node-a.*"))
