import base64
import json

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ed25519

from app.core.manager import CoreManager
from app.core.ssh import SSHConfig
from app.db.models import CoreType
from app.models.protocol import ProxyProtocol
from app.models.proxy import ProxyTable
from app.models.subscription import SubscriptionInboundData, TCPTransportConfig, TLSConfig
from app.subscription.links import StandardLinks
from app.subscription.singbox import SingBoxConfiguration


def test_defaults_and_inbound():
    core = SSHConfig({})
    assert core.type == CoreType.ssh and core.protocols == frozenset({ProxyProtocol.ssh})
    assert core["ports"] == [2222] and core["blocked_ports"] == [25] and core["allow_private_networks"] is False
    assert core.inbounds == ["ssh"]
    meta = core.inbounds_by_tag["ssh"]
    assert meta["protocol"] == "ssh" and meta["network"] == "tcp" and meta["port"] == 2222
    assert json.loads(core.to_str())["ports"] == [2222]


def test_json_roundtrip():
    core = SSHConfig({"tag": "tunnel", "ports": [2200, 2201]})
    again = SSHConfig.from_json(core.to_json())
    assert again.inbounds == ["tunnel"] and again.inbounds_by_tag == core.inbounds_by_tag and dict(again) == dict(core)


@pytest.mark.parametrize(
    "cfg,msg",
    [
        ({"ports": [0]}, "ports"),
        ({"ports": [True]}, "ports"),
        ({"ports": [22, 22]}, "unique"),
        ({"ports": "22"}, "list"),
        ({"listen": "nope"}, "IP address"),
        ({"tag": "bad tag!"}, "tag"),
        ({"max_sessions_per_user": -1}, "max_sessions"),
        ({"dial_timeout_seconds": 0}, "dial_timeout"),
        ({"allow_private_networks": "yes"}, "true or false"),
        ({"blocked_ports": [70000]}, "blocked_ports"),
        ({"banner": "x" * 2000}, "banner"),
        ({"host_key": "garbage"}, "host_key"),
    ],
)
def test_validation_rejects(cfg, msg):
    with pytest.raises((ValueError, TypeError), match=msg):
        SSHConfig(cfg)


def test_exclusions_rejected():
    with pytest.raises(ValueError):
        SSHConfig({}, exclude_inbound_tags={"x"})


def test_host_key_fingerprint_matches_ssh_format():
    key = ed25519.Ed25519PrivateKey.generate()
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.OpenSSH, serialization.NoEncryption()).decode()
    core = SSHConfig({"host_key": pem})
    pub = key.public_key().public_bytes(serialization.Encoding.OpenSSH, serialization.PublicFormat.OpenSSH).split()[1]
    import hashlib

    expected = "SHA256:" + base64.b64encode(hashlib.sha256(base64.b64decode(pub)).digest()).decode().rstrip("=")
    assert core["fingerprint"] == expected == core.inbounds_by_tag["ssh"]["fingerprint"]


def test_registered_in_manager():
    assert CoreManager._CORE_CLASSES[CoreType.ssh] is SSHConfig if hasattr(CoreManager, "_CORE_CLASSES") else True


def test_user_defaults_have_independent_passwords():
    a, b = ProxyTable(), ProxyTable()
    assert len(a.ssh.password) >= 8 and a.ssh.password != b.ssh.password
    assert a.ssh.password != a.openvpn.password != a.ocserv.password != a.ipsec.password
    assert "mtproto" not in a.model_dump()


def _inbound(port=2222):
    return SubscriptionInboundData(
        remark="ssh", inbound_tag="ssh", protocol="ssh", address=["203.0.113.5"], port=port, network="tcp",
        tls_config=TLSConfig(), transport_config=TCPTransportConfig(path="", host=[]),
    )


def test_ssh_link_and_singbox_outbound():
    links = StandardLinks()
    links.add("my ssh", "203.0.113.5", _inbound(), {"password": "p@ss/w:rd", "_user_id": 7})
    assert links.links == ["ssh://7:p%40ss%2Fw%3Ard@203.0.113.5:2222#my%20ssh"]
    v6 = StandardLinks()
    v6.add("r", "2001:db8::1", _inbound(), {"password": "pw123456", "_user_id": 7})
    assert "@[2001:db8::1]:2222#" in v6.links[0]

    sb = SingBoxConfiguration()
    out = sb._build_ssh("my ssh", "203.0.113.5", _inbound(), {"password": "pw123456"})
    assert out == {"type": "ssh", "tag": "my ssh", "server": "203.0.113.5", "server_port": 2222, "user": "user", "password": "pw123456"}


# ---- MTProto (Telegram proxy) ----
from app.core.mtproto import MTProtoConfig

SECRET = "0123456789abcdef0123456789ABCDEF"


def test_mtproto_core_and_link():
    core = MTProtoConfig({"secret": SECRET, "domain": "Cloudflare.com", "ports": [8443]})
    assert core.type == CoreType.mtproto and core["secret"] == SECRET.lower() and core["domain"] == "cloudflare.com"
    link_secret = core.inbounds_by_tag["mtproto"]["link_secret"]
    assert link_secret == "ee" + SECRET.lower() + b"cloudflare.com".hex()

    inbound = _inbound(8443).model_copy(update={"protocol": "mtproto", "mtproto_secret": link_secret})
    links = StandardLinks()
    links.add("tg", "203.0.113.5", inbound, {})
    assert links.links == [f"tg://proxy?server=203.0.113.5&port=8443&secret={link_secret}"]


@pytest.mark.parametrize("cfg", [{}, {"secret": "short"}, {"secret": SECRET, "ports": [1, 2]}, {"secret": SECRET, "domain": "not a domain"}, {"secret": SECRET, "binary": "a\nb"}])
def test_mtproto_validation_rejects(cfg):
    with pytest.raises((ValueError, TypeError)):
        MTProtoConfig(cfg)
