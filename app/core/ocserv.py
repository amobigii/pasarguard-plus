from __future__ import annotations

from app.core.service_core import validate_int
from app.core.vpn import VPNCoreConfig
from app.db.models import CoreType
from app.models.protocol import ProxyProtocol


class OcservConfig(VPNCoreConfig):
    """Cisco AnyConnect compatible core. Users log in with their numeric panel id and ocserv password."""

    CORE_TYPE = CoreType.ocserv
    PROTOCOL = ProxyProtocol.ocserv
    DEFAULT_TAG = "ocserv"
    DEFAULT_PORT = 443
    DEFAULT_NETWORK = "10.66.0.0/22"

    def _validate_extra(self) -> None:
        super()._validate_extra()
        self["max_clients"] = validate_int(self.get("max_clients", 0), "max_clients")
        self["max_sessions_per_user"] = validate_int(self.get("max_sessions_per_user", 0), "max_sessions_per_user")
        disable_udp = self.get("disable_udp", False)
        if not isinstance(disable_udp, bool):
            raise TypeError("disable_udp must be true or false")
        self["disable_udp"] = disable_udp
