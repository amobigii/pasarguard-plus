from __future__ import annotations

from app.core.vpn import VPNCoreConfig
from app.db.models import CoreType
from app.models.protocol import ProxyProtocol


class IPsecConfig(VPNCoreConfig):
    """IKEv2 with EAP-MSCHAPv2. A node can run one such core: it owns UDP 500 and 4500."""

    CORE_TYPE = CoreType.ipsec
    PROTOCOL = ProxyProtocol.ipsec
    NETWORK = "udp"
    DEFAULT_TAG = "ikev2"
    DEFAULT_PORT = 500
    DEFAULT_NETWORK = "10.72.0.0/16"

    def _validate_extra(self) -> None:
        if self["ports"] != [500]:
            raise ValueError("IKEv2 clients always use port 500 (and 4500 behind NAT)")
        super()._validate_extra()
