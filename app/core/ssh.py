from __future__ import annotations

import base64
import hashlib

from cryptography.hazmat.primitives import serialization

from app.core.service_core import ServiceCoreConfig, validate_int, validate_port_list
from app.db.models import CoreType
from app.models.protocol import ProxyProtocol


def host_key_fingerprint(pem: str) -> str:
    """SHA256 fingerprint (the format ssh prints) of a PEM/OpenSSH private key. Raises ValueError if unusable."""
    data = pem.encode()
    try:
        key = serialization.load_ssh_private_key(data, password=None)
    except Exception:
        try:
            key = serialization.load_pem_private_key(data, password=None)
        except Exception as exc:
            raise ValueError("host_key must be an unencrypted OpenSSH, PKCS#8 or PKCS#1 private key") from exc
    public = key.public_key().public_bytes(serialization.Encoding.OpenSSH, serialization.PublicFormat.OpenSSH)
    blob = base64.b64decode(public.split()[1])
    digest = base64.b64encode(hashlib.sha256(blob).digest()).decode().rstrip("=")
    return f"SHA256:{digest}"


class SSHConfig(ServiceCoreConfig):
    """SSH tunnel core: an SSH server that only offers TCP port forwarding."""

    CORE_TYPE = CoreType.ssh
    PROTOCOL = ProxyProtocol.ssh
    NETWORK = "tcp"
    DEFAULT_TAG = "ssh"
    DEFAULT_PORT = 2222

    def _validate_extra(self) -> None:
        host_key = str(self.get("host_key") or "").strip()
        if host_key:
            self["fingerprint"] = host_key_fingerprint(host_key)
            self["host_key"] = host_key
        else:
            self["host_key"] = ""
            self.pop("fingerprint", None)

        banner = self.get("banner", "")
        if not isinstance(banner, str) or len(banner) > 1024:
            raise ValueError("banner must be text of at most 1024 characters")
        self["banner"] = banner

        self["max_sessions_per_user"] = validate_int(self.get("max_sessions_per_user", 0), "max_sessions_per_user")
        self["idle_timeout_seconds"] = validate_int(self.get("idle_timeout_seconds", 0), "idle_timeout_seconds")
        self["dial_timeout_seconds"] = validate_int(
            self.get("dial_timeout_seconds", 10), "dial_timeout_seconds", 1, 120
        )

        allow_private = self.get("allow_private_networks", False)
        if not isinstance(allow_private, bool):
            raise TypeError("allow_private_networks must be true or false")
        self["allow_private_networks"] = allow_private

        self["blocked_ports"] = validate_port_list(self.get("blocked_ports", [25]), "blocked_ports")

    def _extra_metadata(self) -> dict:
        return {"fingerprint": self.get("fingerprint", "")}
