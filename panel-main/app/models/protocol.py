from enum import IntEnum


class ProxyProtocol(IntEnum):
    vmess = 1
    vless = 2
    trojan = 3
    shadowsocks = 4
    wireguard = 5
    hysteria = 6
    masque = 7
    ssh = 8
    openvpn = 9
    ocserv = 10
    ipsec = 11
    mtproto = 12

    @classmethod
    def from_value(cls, value: str) -> ProxyProtocol | None:
        try:
            return _PROXY_PROTOCOL_BY_NAME[value]
        except KeyError:
            return None


_PROXY_PROTOCOL_BY_NAME = {protocol.name: protocol for protocol in ProxyProtocol}
