import datetime
import re
from enum import Enum
from ipaddress import IPv4Address, IPv6Address

from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator, model_validator

from app.models.node import NodeCreate


class ServerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    address: str = Field(description="IPv4 address or domain")
    address_v6: str = ""
    ssh_port: int = Field(default=22, ge=1, le=65535)
    ssh_username: str = Field(default="root", pattern=r"^[a-z_][a-z0-9_-]{0,31}$")
    ssh_password: SecretStr = Field(min_length=1)
    role_vpn: bool = True
    role_tunnel: bool = False

    @field_validator("address")
    @classmethod
    def validate_address(cls, value: str) -> str:
        if not value:
            raise ValueError("address is required")
        return NodeCreate.validate_address(value)

    @field_validator("address_v6")
    @classmethod
    def validate_v6(cls, value: str) -> str:
        return str(IPv6Address(value.strip())) if value.strip() else ""

    @model_validator(mode="after")
    def need_a_role(self):
        if not (self.role_vpn or self.role_tunnel):
            raise ValueError("choose at least one role")
        return self


class ServerUpdate(BaseModel):
    role_vpn: bool
    role_tunnel: bool
    address_v6: str = ""
    ssh_password: SecretStr | None = None

    _v6 = field_validator("address_v6")(ServerCreate.validate_v6.__func__)


class ServerNodeCreate(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    port: int | None = Field(default=None, ge=1, le=65535)
    core_config_id: int = Field(default=1, ge=1)


class ServerNodeInfo(BaseModel):
    node_id: int
    name: str
    port: int


class ManagedNode(BaseModel):
    node_id: int
    server_id: int
    outdated: bool


class ServerResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    address: str
    address_v6: str
    ssh_port: int
    ssh_username: str
    host_key: str
    role_vpn: bool
    role_tunnel: bool
    nodes: list[ServerNodeInfo] = Field(default_factory=list)


class Forward(BaseModel):
    listen_port: int = Field(ge=1, le=65535)
    target_port: int = Field(ge=1, le=65535)
    protocol: str = Field(default="tcp", pattern=r"^(tcp|udp|both)$")


class TunnelCreate(BaseModel):
    name: str
    gateway_server_id: int
    exit_server_id: int
    ipv4: bool = True
    ipv6: bool = False
    gre: bool = True
    udp: bool = True
    tcp: bool = False
    forwards: list[Forward] = Field(min_length=1, max_length=64)
    protection: str = Field(default="none", pattern=r"^(none|wireguard|openvpn)$")
    mtu: int = Field(default=1320, ge=1000, le=1500)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        if not re.fullmatch(r"[a-z0-9-]{1,10}", value):
            raise ValueError("name: up to 10 lowercase letters, digits or dashes")
        return value

    @model_validator(mode="after")
    def validate_choices(self):
        if self.gateway_server_id == self.exit_server_id:
            raise ValueError("choose two different servers")
        if not (self.ipv4 or self.ipv6):
            raise ValueError("choose IPv4, IPv6 or both")
        if not (self.gre or self.udp or self.tcp):
            raise ValueError("choose at least one protocol")
        listening = [(f.listen_port, p) for f in self.forwards for p in ("tcp", "udp") if f.protocol in (p, "both")]
        if len(listening) != len(set(listening)):
            raise ValueError("an input port is used twice")
        return self

    @property
    def paths(self) -> str:
        families = [f for f, on in (("v4", self.ipv4), ("v6", self.ipv6)) if on]
        protocols = [p for p in ("gre", "udp", "tcp") if getattr(self, p)]
        return ",".join(f + p for f in families for p in protocols)


class TunnelResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    gateway_server_id: int
    exit_server_id: int
    number: int
    paths: str
    forwards: list[Forward]
    mtu: int
    protection: str


class TunnelSide(BaseModel):
    reachable: bool
    running: bool = False
    paths: list[str] = Field(default_factory=list)
    error: str = ""


class TunnelStatus(BaseModel):
    gateway: TunnelSide
    exit: TunnelSide


class TunnelSample(BaseModel):
    time: datetime.datetime
    up: bool
    loss: float
    latency_ms: float | None = None
    rx_bytes_per_second: float = 0
    tx_bytes_per_second: float = 0
    paths: list[str] = Field(default_factory=list)


class JobStatus(str, Enum):
    running = "running"
    success = "success"
    failed = "failed"


class Job(BaseModel):
    id: str
    name: str
    status: JobStatus = JobStatus.running
    log: list[str] = Field(default_factory=list)


def require_ipv4(address: str) -> str:
    """Tunnel endpoints must be literal addresses."""
    return str(IPv4Address(address))
