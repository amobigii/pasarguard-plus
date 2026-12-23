"""Cores for the certificate based VPN services: AnyConnect (ocserv), OpenVPN and IKEv2 (strongSwan)."""

from __future__ import annotations

import datetime
from ipaddress import IPv4Network, ip_address

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

from app.core.service_core import ServiceCoreConfig

DEFAULT_SERVER_NAME = "vpn.internal"


def generate_pki(server_name: str) -> tuple[str, str, str]:
    """A private CA and a server certificate signed by it. The CA key is thrown away."""
    now = datetime.datetime.now(datetime.UTC)

    def build(subject: str, issuer: str, public_key):
        return (
            x509.CertificateBuilder()
            .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, subject)]))
            .issuer_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, issuer)]))
            .public_key(public_key)
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - datetime.timedelta(days=1))
            .not_valid_after(now + datetime.timedelta(days=3650))
        )

    ca_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    ca_name = f"{server_name} CA"[:64]
    usage = dict.fromkeys(
        ("content_commitment", "data_encipherment", "key_agreement", "encipher_only", "decipher_only"), False
    )
    ca = (
        build(ca_name, ca_name, ca_key.public_key())
        .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
        .add_extension(
            x509.KeyUsage(digital_signature=False, key_encipherment=False, key_cert_sign=True, crl_sign=True, **usage),
            critical=True,
        )
        .sign(ca_key, hashes.SHA256())
    )
    try:
        san = x509.IPAddress(ip_address(server_name))
    except ValueError:
        san = x509.DNSName(server_name)
    cert = (
        build(server_name, ca_name, key.public_key())
        .add_extension(x509.SubjectAlternativeName([san]), critical=False)
        .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
        .add_extension(
            x509.KeyUsage(digital_signature=True, key_encipherment=True, key_cert_sign=False, crl_sign=False, **usage),
            critical=True,
        )
        .sign(ca_key, hashes.SHA256())
    )
    pem = serialization.Encoding.PEM
    private = key.private_bytes(pem, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    return ca.public_bytes(pem).decode(), cert.public_bytes(pem).decode(), private.decode()


class VPNCoreConfig(ServiceCoreConfig):
    DEFAULT_NETWORK: str

    def _validate_extra(self) -> None:
        if len(self["ports"]) != 1:
            raise ValueError(f"{self.CORE_TYPE.value} core listens on exactly one port")

        server_name = str(self.get("server_name") or DEFAULT_SERVER_NAME).strip()
        if len(server_name) > 64 or any(c in server_name for c in ' "{}<>&\r\n\0'):
            raise ValueError("server_name must be a host name or IP address of at most 64 characters")
        self["server_name"] = server_name

        ca, cert, key = (str(self.get(k) or "").strip() for k in ("ca_cert", "server_cert", "server_key"))
        if bool(cert) != bool(key):
            raise ValueError("server_cert and server_key must be set together")
        if not cert:
            ca, cert, key = (pem.strip() for pem in generate_pki(server_name))
        self["ca_cert"], self["server_cert"], self["server_key"] = ca, cert, key

        try:
            network = IPv4Network(str(self.get("ipv4_network") or self.DEFAULT_NETWORK), strict=False)
        except ValueError as exc:
            raise ValueError("ipv4_network must be an IPv4 CIDR") from exc
        if not 8 <= network.prefixlen <= 29:
            raise ValueError("ipv4_network must be between /8 and /29")
        self["ipv4_network"] = str(network)

        dns = self.get("dns") or ["1.1.1.1", "8.8.8.8"]
        if not isinstance(dns, list) or not all(isinstance(server, str) for server in dns):
            raise TypeError("dns must be a list of IP addresses")
        for server in dns:
            ip_address(server)
        self["dns"] = dns

        binary = self.get("binary", "")
        if not isinstance(binary, str) or len(binary) > 256 or any(c in binary for c in " \n\r\0"):
            raise ValueError("binary must be a path of at most 256 characters without spaces")
        self["binary"] = binary.strip()

    def _extra_metadata(self) -> dict:
        """What subscriptions need to build client profiles. Never includes the server key."""
        return {"vpn": {"ca_cert": self["ca_cert"], "server_name": self["server_name"], "proto": self.get("proto", "")}}
