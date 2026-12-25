"""Optional encryption for a tunnel: a WireGuard or OpenVPN link that runs inside the smartgre tunnel.

smartgre carries the packets but has no encryption or authentication of its own. With protection on,
forwarded traffic goes to the inner address of this second link. Keys are generated for each
deployment, written only to the two servers and never stored by the panel.
"""

import base64
import datetime
import secrets

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, x25519
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

PROTECTIONS = ("none", "wireguard", "openvpn")


def interface(name: str) -> str:
    return f"pgx-{name}"


def inner_address(number: int, role: str) -> str:
    return f"10.98.{number}.{1 if role == 'gateway' else 2}"


def port(number: int) -> int:
    return 34000 + number


def _wireguard_pair() -> tuple[str, str]:
    key = x25519.X25519PrivateKey.generate()
    raw = serialization.Encoding.Raw
    private = key.private_bytes(raw, serialization.PrivateFormat.Raw, serialization.NoEncryption())
    public = key.public_key().public_bytes(raw, serialization.PublicFormat.Raw)
    return base64.b64encode(private).decode(), base64.b64encode(public).decode()


def _certificate(role: str) -> tuple[str, str]:
    """Self signed; each side trusts exactly the other side's certificate."""
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, f"pg-tunnel-{role}")])
    usage = ExtendedKeyUsageOID.SERVER_AUTH if role == "exit" else ExtendedKeyUsageOID.CLIENT_AUTH
    now = datetime.datetime.now(datetime.UTC)
    certificate = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - datetime.timedelta(days=2))
        .not_valid_after(now + datetime.timedelta(days=3650))
        .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
        .add_extension(x509.ExtendedKeyUsage([usage]), critical=False)
        .add_extension(
            x509.KeyUsage(
                digital_signature=True,
                key_agreement=True,
                key_cert_sign=True,
                content_commitment=False,
                key_encipherment=False,
                data_encipherment=False,
                crl_sign=False,
                encipher_only=False,
                decipher_only=False,
            ),
            critical=True,
        )
        .sign(key, hashes.SHA256())
    )
    pem = serialization.Encoding.PEM
    private = key.private_bytes(pem, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    return certificate.public_bytes(pem).decode(), private.decode()


def _rules(name: str, number: int, role: str, action: str) -> list[str]:
    """Firewall rules of the inner link (action is -I to add, -D to delete)."""
    if role != "gateway":
        return []
    dev = interface(name)
    rules = [
        f"iptables {action} FORWARD -i {dev} -j ACCEPT",
        f"iptables {action} FORWARD -o {dev} -j ACCEPT",
        f"iptables -t nat {action} POSTROUTING -o {dev} -j SNAT --to-source {inner_address(number, role)}",
        f"iptables -t mangle {action} FORWARD -o {dev} -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --clamp-mss-to-pmtu",
    ]
    return rules


def generate(protection: str) -> dict:
    """Secrets for both sides of one deployment."""
    if protection == "wireguard":
        keys = {role: _wireguard_pair() for role in ("gateway", "exit")}
        return {"keys": keys, "shared": base64.b64encode(secrets.token_bytes(32)).decode()}
    if protection == "openvpn":
        return {"certificates": {role: _certificate(role) for role in ("gateway", "exit")}}
    return {}


def _file(path: str, content: str) -> str:
    return f"cat >{path} <<'PGEOF'\n{content.rstrip()}\nPGEOF\nchmod 600 {path}\n"


def _wireguard_script(name: str, number: int, mtu: int, role: str, material: dict) -> str:
    peer_role = "exit" if role == "gateway" else "gateway"
    dev = interface(name)
    lines = [
        "[Interface]",
        f"PrivateKey = {material['keys'][role][0]}",
        f"Address = {inner_address(number, role)}/30",
        f"ListenPort = {port(number)}",
        f"MTU = {mtu - 80}",
        *[f"PostUp = {rule}" for rule in _rules(name, number, role, "-I")],
        *[f"PostDown = {rule}" for rule in _rules(name, number, role, "-D")],
        "[Peer]",
        f"PublicKey = {material['keys'][peer_role][1]}",
        f"PresharedKey = {material['shared']}",
        f"AllowedIPs = {inner_address(number, peer_role)}/32",
    ]
    if role == "gateway":
        lines += [f"Endpoint = 10.99.{number}.2:{port(number)}", "PersistentKeepalive = 25"]
    return (
        "command -v wg-quick >/dev/null 2>&1 || "
        "(apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq wireguard-tools)\n"
        "mkdir -p /etc/wireguard\n"
        + _file(f"/etc/wireguard/{dev}.conf", "\n".join(lines))
        + f"systemctl enable wg-quick@{dev} >/dev/null 2>&1\nsystemctl restart wg-quick@{dev}\n"
    )


def _openvpn_script(name: str, number: int, mtu: int, role: str, material: dict) -> str:
    peer_role = "exit" if role == "gateway" else "gateway"
    dev = interface(name)
    certificate, key = material["certificates"][role]
    lines = [
        f"dev {dev}",
        "dev-type tun",
        "proto udp",
        f"local 10.99.{number}.{1 if role == 'gateway' else 2}",
        f"port {port(number)}",
        f"ifconfig {inner_address(number, role)} {inner_address(number, peer_role)}",
        f"tun-mtu {mtu - 100}",
        "keepalive 10 60",
        "cipher AES-256-GCM",
        "data-ciphers AES-256-GCM:CHACHA20-POLY1305",
        "tls-version-min 1.2",
        "persist-key",
        "persist-tun",
    ]
    if role == "gateway":
        lines += ["tls-client", f"remote 10.99.{number}.2 {port(number)}", "remote-cert-tls server", "nobind"]
        lines.remove(f"port {port(number)}")
        lines.remove(f"local 10.99.{number}.1")
    else:
        lines += ["tls-server", "dh none", "remote-cert-tls client"]
    for tag, value in (("ca", material["certificates"][peer_role][0]), ("cert", certificate), ("key", key)):
        lines.append(f"<{tag}>\n{value.strip()}\n</{tag}>")
    dropin = f"/etc/systemd/system/openvpn@{dev}.service.d"
    unit = ["[Unit]", f"After=smartgre@{name}.service", "[Service]", "Restart=always", "RestartSec=5"]
    unit += [f"ExecStartPost=-/usr/sbin/{rule}" for rule in _rules(name, number, role, "-I")]
    unit += [f"ExecStopPost=-/usr/sbin/{rule}" for rule in _rules(name, number, role, "-D")]
    return (
        "command -v openvpn >/dev/null 2>&1 || "
        "(apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq openvpn)\n"
        f"mkdir -p /etc/openvpn {dropin}\n"
        + _file(f"/etc/openvpn/{dev}.conf", "\n".join(lines))
        + _file(f"{dropin}/pasarguard.conf", "\n".join(unit))
        + f"systemctl daemon-reload\nsystemctl enable openvpn@{dev} >/dev/null 2>&1\nsystemctl restart openvpn@{dev}\n"
    )


def remove_script(name: str) -> str:
    dev = interface(name)
    return (
        f"for unit in wg-quick@{dev} openvpn@{dev}; do systemctl disable --now $unit >/dev/null 2>&1 || true; done\n"
        f"rm -rf /etc/wireguard/{dev}.conf /etc/openvpn/{dev}.conf /etc/systemd/system/openvpn@{dev}.service.d\n"
    )


def apply_script(protection: str, name: str, number: int, mtu: int, role: str, material: dict) -> str:
    """Shell lines that set up one side; also clears a previous protection of this tunnel."""
    builder = {"wireguard": _wireguard_script, "openvpn": _openvpn_script}.get(protection)
    return remove_script(name) + (builder(name, number, mtu, role, material) if builder else "")
