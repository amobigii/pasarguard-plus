"""Shared base for cores that run one VPN *service* on the node (ssh, openvpn, ocserv, ipsec, mtproto).

Xray cores describe many inbounds in one JSON document and WireGuard has its own model.
A service core is simpler: one daemon, one protocol, a handful of options. The panel validates the
options, exposes the daemon as a single inbound (so groups and hosts work like for any other protocol)
and ships the JSON to the node unchanged.
"""

from __future__ import annotations

import json
import re
from copy import deepcopy
from ipaddress import ip_address
from pathlib import PosixPath
from typing import ClassVar

import commentjson

from app.core.abstract_core import AbstractCore
from app.db.models import CoreType
from app.models.protocol import ProxyProtocol

_TAG_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$")


def validate_port_list(value, field: str) -> list[int]:
    """A non-empty-or-empty list of unique TCP/UDP ports."""
    if not isinstance(value, list):
        raise TypeError(f"{field} must be a list of ports")
    ports: list[int] = []
    for port in value:
        if isinstance(port, bool) or not isinstance(port, int) or not 1 <= port <= 65535:
            raise ValueError(f"{field} entries must be integers between 1 and 65535")
        ports.append(port)
    if len(set(ports)) != len(ports):
        raise ValueError(f"{field} entries must be unique")
    return ports


def validate_int(value, field: str, minimum: int = 0, maximum: int | None = None) -> int:
    if (
        isinstance(value, bool)
        or not isinstance(value, int)
        or value < minimum
        or (maximum is not None and value > maximum)
    ):
        bounds = f"between {minimum} and {maximum}" if maximum is not None else f"{minimum} or more"
        raise ValueError(f"{field} must be an integer {bounds}")
    return value


class ServiceCoreConfig(dict, AbstractCore):
    CORE_TYPE: ClassVar[CoreType]
    PROTOCOL: ClassVar[ProxyProtocol]
    NETWORK: ClassVar[str] = "tcp"
    DEFAULT_TAG: ClassVar[str]
    DEFAULT_PORT: ClassVar[int]

    def __init__(
        self,
        config: dict | str | PosixPath | None = None,
        exclude_inbound_tags: set[str] | None = None,
        fallbacks_inbound_tags: set[str] | None = None,
        skip_validation: bool = False,
    ):
        if config is None:
            config = {}
        if isinstance(config, str):
            config = commentjson.loads(config)
        if isinstance(config, dict):
            config = deepcopy(config)

        super().__init__(config)

        self.exclude_inbound_tags = set(exclude_inbound_tags or set())
        self.fallbacks_inbound_tags = set(fallbacks_inbound_tags or set())
        self._inbounds: list[str] = []
        self._inbounds_by_tag: dict[str, dict] = {}

        if skip_validation:
            return

        self._validate()
        self._resolve_inbounds()

    # ---- AbstractCore ----
    @property
    def type(self) -> str:
        return self.CORE_TYPE

    @property
    def inbounds(self) -> list[str]:
        return self._inbounds

    @property
    def inbounds_by_tag(self) -> dict:
        return self._inbounds_by_tag

    @property
    def protocols(self) -> frozenset[ProxyProtocol]:
        return frozenset((self.PROTOCOL,))

    def to_str(self, **json_kwargs) -> str:
        return json.dumps(self, **json_kwargs)

    def to_json(self) -> dict:
        return {
            "type": self.type,
            "config": dict(self),
            "exclude_inbound_tags": [],
            "fallbacks_inbound_tags": [],
            "inbounds": self.inbounds,
            "inbounds_by_tag": self.inbounds_by_tag,
        }

    @classmethod
    def from_json(cls, data: dict):
        instance = cls(config=data.get("config", {}), skip_validation=True)
        if "inbounds" in data:
            instance._inbounds = data["inbounds"]
        if "inbounds_by_tag" in data:
            instance._inbounds_by_tag = data["inbounds_by_tag"]
        return instance

    def copy(self):
        return deepcopy(self)

    # ---- validation ----
    def _validate(self) -> None:
        name = self.CORE_TYPE.value
        if self.exclude_inbound_tags:
            raise ValueError("exclude_inbound_tags is only supported for xray cores")
        if self.fallbacks_inbound_tags:
            raise ValueError("fallbacks_inbound_tags is only supported for xray cores")

        tag = str(self.get("tag") or self.DEFAULT_TAG).strip()
        if not _TAG_RE.fullmatch(tag):
            raise ValueError("tag must start with a letter or digit and contain only letters, digits, '_', '.', or '-'")
        self["tag"] = tag

        listen = str(self.get("listen") or "").strip()
        if listen:
            try:
                ip_address(listen)
            except ValueError as exc:
                raise ValueError("listen must be an IP address (leave empty to listen on all interfaces)") from exc
        self["listen"] = listen

        ports = validate_port_list(self.get("ports", [self.DEFAULT_PORT]), "ports")
        if not ports:
            raise ValueError(f"{name} core needs at least one port")
        self["ports"] = ports

        self._validate_extra()

    def _validate_extra(self) -> None:
        """Protocol specific options. Subclasses override."""

    def _extra_metadata(self) -> dict:
        """Extra inbound fields subscriptions may need. Subclasses override."""
        return {}

    def _resolve_inbounds(self) -> None:
        tag = self["tag"]
        metadata = {
            "tag": tag,
            "protocol": self.PROTOCOL.name,
            "network": self.NETWORK,
            "tls": "none",
            "port": self["ports"][0],
            "ports": list(self["ports"]),
            **self._extra_metadata(),
        }
        self._inbounds = [tag]
        self._inbounds_by_tag = {tag: metadata}
