from __future__ import annotations

import re

from app.core.service_core import ServiceCoreConfig
from app.db.models import CoreType
from app.models.protocol import ProxyProtocol

_SECRET_RE = re.compile(r"^[0-9a-fA-F]{32}$")
_DOMAIN_RE = re.compile(r"^(?=.{1,253}$)([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$")


class MTProtoConfig(ServiceCoreConfig):
    """Telegram proxy core: one MTProto (fake-TLS) proxy with a single secret shared by every user."""

    CORE_TYPE = CoreType.mtproto
    PROTOCOL = ProxyProtocol.mtproto
    NETWORK = "tcp"
    DEFAULT_TAG = "mtproto"
    DEFAULT_PORT = 443

    def _validate_extra(self) -> None:
        if len(self["ports"]) != 1:
            raise ValueError("mtproto core listens on exactly one port")

        secret = str(self.get("secret") or "").strip()
        if not _SECRET_RE.fullmatch(secret):
            raise ValueError("secret must be exactly 32 hexadecimal characters (16 random bytes)")
        self["secret"] = secret.lower()

        domain = str(self.get("domain") or "www.google.com").strip().lower()
        if not _DOMAIN_RE.fullmatch(domain):
            raise ValueError("domain must be a hostname used for the fake TLS handshake, e.g. www.google.com")
        self["domain"] = domain

        binary = self.get("binary", "")
        if not isinstance(binary, str) or len(binary) > 256 or any(c in binary for c in "\n\r\0"):
            raise ValueError("binary must be a path of at most 256 characters")
        self["binary"] = binary.strip()

    def _extra_metadata(self) -> dict:
        return {"link_secret": "ee" + self["secret"] + self["domain"].encode().hex()}
