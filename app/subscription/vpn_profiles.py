"""Downloadable client profiles: OpenVPN ``.ovpn`` and Apple ``.mobileconfig`` for IKEv2, zipped."""

import io
import plistlib
import ssl
import uuid
import zipfile
from typing import ClassVar

from app.models.subscription import SubscriptionInboundData

from .base import BaseSubscription
from .wireguard import WireGuardConfiguration


class _ProfileArchive(BaseSubscription):
    PROTOCOL: str
    EXTENSION: str

    def __init__(self):
        self.proxy_remarks = []
        self.configs: list[tuple[str, bytes]] = []

    def add(self, remark: str, address: str, inbound: SubscriptionInboundData, settings: dict):
        user_id = settings.get("_user_id")
        password = settings.get("password")
        if inbound.protocol != self.PROTOCOL or user_id is None or not password:
            return
        self.configs.append((remark, self.build(remark, address, inbound, str(user_id), password)))

    def build(self, remark, address, inbound, username: str, password: str) -> bytes:
        raise NotImplementedError

    def render(self) -> bytes:
        buffer = io.BytesIO()
        used: set[str] = set()
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
            for remark, content in self.configs:
                name = WireGuardConfiguration._archive_name(remark, used).removesuffix(".conf")
                archive.writestr(name + self.EXTENSION, content)
        return buffer.getvalue()


class OpenVPNProfiles(_ProfileArchive):
    PROTOCOL = "openvpn"
    EXTENSION = ".ovpn"

    def build(self, remark, address, inbound, username, password) -> bytes:
        options = inbound.vpn_options
        proto = "tcp" if options.get("proto") == "tcp" else "udp"
        lines = [
            "client",
            "dev tun",
            f"proto {proto}",
            f"remote {str(address).strip('[]')} {inbound.port}",
            "nobind",
            "resolv-retry infinite",
            "persist-tun",
            "remote-cert-tls server",
            "verb 3",
            "<auth-user-pass>",
            username,
            password,
            "</auth-user-pass>",
        ]
        if ca := options.get("ca_cert"):
            lines += ["<ca>", ca, "</ca>"]
        return ("\n".join(lines) + "\n").encode()


class IKEv2Profiles(_ProfileArchive):
    PROTOCOL = "ipsec"
    EXTENSION = ".mobileconfig"

    def build(self, remark, address, inbound, username, password) -> bytes:
        options = inbound.vpn_options
        host = str(address).strip("[]")

        def payload(kind: str, **fields) -> dict:
            identifier = str(uuid.uuid5(uuid.NAMESPACE_URL, f"{kind}/{remark}/{host}/{username}")).upper()
            return {
                "PayloadType": kind,
                "PayloadUUID": identifier,
                "PayloadIdentifier": f"pasarguard.{identifier}",
                "PayloadVersion": 1,
                "PayloadDisplayName": remark,
                **fields,
            }

        content = [
            payload(
                "com.apple.vpn.managed",
                UserDefinedName=remark,
                VPNType="IKEv2",
                IKEv2={
                    "RemoteAddress": host,
                    "RemoteIdentifier": options.get("server_name", host),
                    "LocalIdentifier": username,
                    "AuthenticationMethod": "None",
                    "ExtendedAuthEnabled": 1,
                    "AuthName": username,
                    "AuthPassword": password,
                },
            )
        ]
        if ca := options.get("ca_cert"):
            content.append(payload("com.apple.security.root", PayloadContent=ssl.PEM_cert_to_DER_cert(ca.strip())))
        return plistlib.dumps(payload("Configuration", PayloadContent=content))


class VPNAccounts(BaseSubscription):
    """Per-host login details of the account-based VPN protocols, for the subscription page."""

    PROTOCOLS = ("openvpn", "ipsec", "ocserv", "ssh")
    BUILDERS: ClassVar[dict[str, type[_ProfileArchive]]] = {"openvpn": OpenVPNProfiles, "ipsec": IKEv2Profiles}

    def __init__(self):
        self.proxy_remarks = []
        self.items: list[dict] = []

    def add(self, remark: str, address: str, inbound: SubscriptionInboundData, settings: dict):
        user_id = settings.get("_user_id")
        password = settings.get("password")
        if inbound.protocol not in self.PROTOCOLS or user_id is None or not password:
            return
        item = {
            "protocol": inbound.protocol,
            "remark": remark,
            "host": str(address).strip("[]"),
            "port": inbound.port,
            "username": str(user_id),
            "password": password,
        }
        if builder := self.BUILDERS.get(inbound.protocol):
            item["content"] = builder().build(remark, address, inbound, str(user_id), password)
            item["extension"] = builder.EXTENSION
        self.items.append(item)

    def render(self) -> list[dict]:
        return self.items
