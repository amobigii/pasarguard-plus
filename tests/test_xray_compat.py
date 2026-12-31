from app.core.xray import XRayConfig
from app.utils.xray_compat import modernize_outbound


def test_nested_servers_become_flat():
    vless = modernize_outbound(
        {
            "protocol": "vless",
            "settings": {"vnext": [{"address": "a", "port": 1, "users": [{"id": "u", "encryption": "none"}]}]},
            "mux": {"enabled": True, "concurrency": 8},
            "proxySettings": {"tag": "up"},
        }
    )
    assert vless["settings"] == {
        "address": "a",
        "port": 1,
        "id": "u",
        "encryption": "none",
        "multiplex": {"maxInnerConns": 8},
    }
    assert vless["streamSettings"]["sockopt"] == {"dialerProxy": "up"} and "proxySettings" not in vless
    socks = modernize_outbound(
        {"protocol": "socks", "settings": {"servers": [{"address": "a", "port": 1, "users": [{"user": "x", "pass": "y"}]}]}}
    )
    assert socks["settings"] == {"address": "a", "port": 1, "user": "x", "pass": "y"}


def test_stored_core_config_is_sent_in_the_new_form():
    stored = {
        "inbounds": [{"tag": "in", "protocol": "vless", "port": 443, "settings": {"clients": []}}],
        "outbounds": [{"tag": "o", "protocol": "trojan", "settings": {"servers": [{"address": "a", "port": 1}]}}],
    }
    assert XRayConfig(stored)["outbounds"][0]["settings"] == {"address": "a", "port": 1}
    assert "servers" in stored["outbounds"][0]["settings"]
