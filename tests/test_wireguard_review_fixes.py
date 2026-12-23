import pytest

from app.core.wireguard import WireGuardConfig
from app.models.subscription import SubscriptionInboundData, TCPTransportConfig, TLSConfig
from app.subscription.wireguard import WireGuardConfiguration
from app.utils.crypto import generate_wireguard_keypair

PRIVATE, PUBLIC = generate_wireguard_keypair()
SERVER_PUBLIC = generate_wireguard_keypair()[1]


def _inbound(**overrides) -> SubscriptionInboundData:
    data = dict(
        remark="wg",
        inbound_tag="wg0",
        protocol="wireguard",
        address=["203.0.113.5"],
        port=51820,
        network="udp",
        tls_config=TLSConfig(),
        transport_config=TCPTransportConfig(path="", host=[]),
        wireguard_public_key=SERVER_PUBLIC,
        wireguard_allowed_ips=["0.0.0.0/0", "::/0"],
    )
    data.update(overrides)
    return SubscriptionInboundData(**data)


def _render(address: str, inbound: SubscriptionInboundData) -> str:
    gen = WireGuardConfiguration()
    gen.add("wg", address, inbound, {"private_key": PRIVATE, "peer_ips": ["10.8.0.2/32"]})
    assert gen.configs, "generator produced nothing"
    return gen.configs[0][1]


def test_ipv6_endpoint_is_bracketed_in_conf():
    conf = _render("2001:db8::1", _inbound())
    assert "Endpoint = [2001:db8::1]:51820" in conf


def test_already_bracketed_ipv6_is_not_double_wrapped():
    conf = _render("[2001:db8::1]", _inbound())
    assert "Endpoint = [2001:db8::1]:51820" in conf


def test_ipv4_and_hostnames_are_left_alone():
    assert "Endpoint = 203.0.113.5:51820" in _render("203.0.113.5", _inbound())
    assert "Endpoint = vpn.example.com:51820" in _render("vpn.example.com", _inbound())


def test_missing_allowed_ips_falls_back_instead_of_crashing():
    conf = _render("203.0.113.5", _inbound(wireguard_allowed_ips=[]))
    assert "AllowedIPs = 0.0.0.0/0, ::/0" in conf


def test_wireguard_uri_brackets_ipv6():
    gen = WireGuardConfiguration()
    components = gen._build_wireguard_components("wg", "2001:db8::1", _inbound(), {"private_key": PRIVATE, "peer_ips": ["10.8.0.2/32"]})
    assert "@[2001:db8::1]:51820/" in components["uri"]


def _core(**overrides) -> dict:
    cfg = {"interface_name": "wg0", "private_key": PRIVATE, "listen_port": 51820, "address": ["10.8.0.1/24"]}
    cfg.update(overrides)
    return cfg


def test_valid_core_config_still_loads():
    assert WireGuardConfig(_core())["address"] == ["10.8.0.1/24"]


@pytest.mark.parametrize("port", [True, False, 0, 70000, "51820", None])
def test_listen_port_rejects_non_ports(port):
    with pytest.raises(ValueError):
        WireGuardConfig(_core(listen_port=port))


def test_empty_address_list_is_rejected():
    with pytest.raises(ValueError, match="at least one"):
        WireGuardConfig(_core(address=[]))


def test_duplicate_addresses_are_rejected():
    with pytest.raises(ValueError, match="unique"):
        WireGuardConfig(_core(address=["10.8.0.1/24", "10.8.0.1/24"]))
