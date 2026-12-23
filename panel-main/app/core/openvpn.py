from __future__ import annotations

from app.core.vpn import VPNCoreConfig
from app.db.models import CoreType
from app.models.protocol import ProxyProtocol


class OpenVPNConfig(VPNCoreConfig):
    CORE_TYPE = CoreType.openvpn
    PROTOCOL = ProxyProtocol.openvpn
    DEFAULT_TAG = "openvpn"
    DEFAULT_PORT = 1194
    DEFAULT_NETWORK = "10.70.0.0/16"

    def _validate_extra(self) -> None:
        self["proto"] = str(self.get("proto") or "udp").lower()
        if self["proto"] not in ("udp", "tcp"):
            raise ValueError("proto must be udp or tcp")
        super()._validate_extra()
