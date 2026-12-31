"""Rewrite Xray outbounds into the form Xray 26.12.22 and newer accept.

The new core refuses `settings.vnext`, `settings.servers`, `proxySettings` and `allowInsecure`, and reads
Mux for VLESS / VMess from `settings.multiplex`. Older cores (25.9.11+) already accept the flat form.
"""

from copy import deepcopy


def _flatten_settings(protocol: str, settings: dict) -> dict:
    key = "vnext" if protocol in ("vless", "vmess") else "servers"
    if protocol not in ("vless", "vmess", "trojan", "shadowsocks", "socks", "http") or key not in settings:
        return settings
    flat = {k: v for k, v in settings.items() if k != key}
    # the flat form holds one server and one user; cores have refused more than one for a while
    server = dict((settings[key] or [{}])[0])
    users = server.pop("users", None)
    flat.update(server)
    if users:
        user = dict(users[0])
        if protocol in ("socks", "http") and "pass" not in user and "password" in user:
            user["pass"] = user.pop("password")
        flat.update(user)
    flat.pop("alterId", None)
    return flat


def modernize_outbound(outbound: dict) -> dict:
    result = deepcopy(outbound)
    protocol = result.get("protocol", "")
    if isinstance(result.get("settings"), dict):
        result["settings"] = _flatten_settings(protocol, result["settings"])

    proxy = result.pop("proxySettings", None)
    if proxy and proxy.get("tag"):
        result.setdefault("streamSettings", {}).setdefault("sockopt", {}).setdefault("dialerProxy", proxy["tag"])

    tls = (result.get("streamSettings") or {}).get("tlsSettings")
    if isinstance(tls, dict):
        tls.pop("allowInsecure", None)

    mux = result.get("mux")
    if mux and protocol in ("trojan", "shadowsocks"):
        # new servers drop Mux over these protocols
        del result["mux"]
    elif mux and mux.get("enabled") and protocol in ("vless", "vmess"):
        # `mux` stays for older clients, which do not read `multiplex`
        names = {
            "concurrency": "maxInnerConns",
            "xudpConcurrency": "xudpMaxInnerConns",
            "xudpProxyUDP443": "xudpProxyUDP443",
        }
        multiplex = {new: mux[old] for old, new in names.items() if mux.get(old) is not None}
        result.setdefault("settings", {}).setdefault("multiplex", multiplex)
    return result


def modernize_config(config: dict) -> dict:
    """The same config with every outbound rewritten; the given one is not changed."""
    if not isinstance(config.get("outbounds"), list):
        return config
    return {**config, "outbounds": [modernize_outbound(o) if isinstance(o, dict) else o for o in config["outbounds"]]}
