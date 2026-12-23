import pytest

from app.core.ocserv import OcservConfig
from app.subscription.links import StandardLinks


def test_defaults_and_inbound():
    core = OcservConfig({})
    assert core["ports"] == [443] and core["ipv4_network"] == "10.66.0.0/22"
    assert core.inbounds_by_tag["ocserv"]["protocol"] == "ocserv"


@pytest.mark.parametrize(
    "config",
    [{"ports": [1, 2]}, {"server_cert": "x"}, {"ipv4_network": "10.0.0.0/31"}, {"dns": ["a.b"]}, {"max_clients": -1}],
)
def test_invalid(config):
    with pytest.raises((ValueError, TypeError)):
        OcservConfig(config)


def test_link_uses_numeric_user_id():
    link = StandardLinks._build_ocserv(
        StandardLinks(), "My VPN", "vpn.example.com", type("I", (), {"port": 443})(), {"password": "p&ss word", "_user_id": 7}
    )
    assert link.startswith("anyconnect://connect/?")
    assert "prefill_username=7" in link and "prefill_password=p%26ss%20word" in link
