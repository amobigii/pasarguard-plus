"""Install a node on a remote server over SSH and register it.

Every install is its own container with its own port, certificate, API key and data directory,
so one server can host several nodes. The SSH password is used once and never stored or logged.
"""

import asyncio
import datetime
import hashlib
import os
import re
import secrets
import shlex
import uuid
from ipaddress import ip_address
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

from app.models.admin import AdminDetails
from app.models.node import NodeCreate
from app.models.server import Job, ServerNodeCreate
from app.operation import OperatorType, jobs, net_tuning
from app.operation.node import NodeOperation
from app.operation.ssh import Remote

# A ready image to pull instead of building the bundled source on the server.
NODE_IMAGE = os.getenv("NODE_INSTALL_IMAGE", "").strip()
# Images built by the release workflow of this repository
RELEASE_IMAGE = os.getenv("NODE_INSTALL_REGISTRY", "ghcr.io/amobigii/pasarguard-plus-node")
RELEASE_URL = os.getenv("NODE_INSTALL_RELEASES", "https://github.com/amobigii/pasarguard-plus/releases/latest/download")
NODE_SOURCE = Path(os.getenv("NODE_INSTALL_SOURCE", Path(__file__).parents[2] / "node-source" / "node.tar.gz"))


def generate_certificate(address: str) -> tuple[str, str]:
    """Self signed EC certificate for one node (small enough for the server_ca column)."""
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "pasarguard-node")])
    try:
        san = x509.IPAddress(ip_address(address))
    except ValueError:
        san = x509.DNSName(address)
    now = datetime.datetime.now(datetime.UTC)
    certificate = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - datetime.timedelta(days=1))
        .not_valid_after(now + datetime.timedelta(days=3650))
        .add_extension(x509.SubjectAlternativeName([san]), critical=False)
        .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
        .sign(key, hashes.SHA256())
    )
    pem = serialization.Encoding.PEM
    private = key.private_bytes(pem, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    return certificate.public_bytes(pem).decode(), private.decode()


def container_name(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:32] or "node"
    return f"pg-node-{slug}-{secrets.token_hex(3)}"


def current_image() -> str:
    """The node image this panel installs: tagged with the hash of the bundled source."""
    if NODE_IMAGE:
        return NODE_IMAGE
    return f"pasarguard-node-local:{hashlib.sha256(NODE_SOURCE.read_bytes()).hexdigest()[:12]}"


def prepare_image_script(container: str, image: str, archive: str | None) -> str:
    """Make sure the server has the node image."""
    quoted_image = shlex.quote(image)
    if archive:
        # ready image from the registry, else from the release file, else build the bundled source
        digest = image.rsplit(":", 1)[-1]
        release = shlex.quote(f"{RELEASE_IMAGE}:src-{digest}")
        download = shlex.quote(f"{RELEASE_URL}/node-{digest}-")
        prepare = f"""
if ! docker image inspect {quoted_image} >/dev/null 2>&1; then
  case $(uname -m) in x86_64) arch=amd64 ;; aarch64|arm64) arch=arm64 ;; *) arch=none ;; esac
  command -v curl >/dev/null 2>&1 || (apt-get update && apt-get install -y curl)
  if docker pull {release}; then
    docker tag {release} {quoted_image}
  elif curl -fL --retry 3 -o /tmp/{container}.image {download}"$arch".tar.gz && docker load -i /tmp/{container}.image; then
    docker tag {release} {quoted_image}
  else
    echo "No ready image, building on this server"
    build=$(mktemp -d)
    tar xzf {shlex.quote(archive)} -C "$build"
    docker build -t {quoted_image} "$build"
    rm -rf "$build"
  fi
  rm -f /tmp/{container}.image
fi
rm -f {shlex.quote(archive)}
"""
    else:
        prepare = f"docker pull {quoted_image}\n"
    return prepare


def update_script(container: str, image: str, archive: str | None) -> str:
    """Recreate a node on the current image, keeping its settings. The old one comes back if the new one fails."""
    directory = f"/var/lib/pg-nodes/{container}"
    return f"""set -eu
exec 2>&1
{prepare_image_script(container, image, archive)}
{net_tuning.SCRIPT}port=$(sed -n 's/^SERVICE_PORT=//p' {directory}/node.env)
[ -n "$port" ] || {{ echo "Node settings not found on the server"; exit 1; }}
docker rm -f {container}-old >/dev/null 2>&1 || true
docker stop {container} >/dev/null
docker rename {container} {container}-old
device=""
[ -e /dev/net/tun ] && device="--device /dev/net/tun"
restore() {{
  docker rm -f {container} >/dev/null 2>&1 || true
  docker rename {container}-old {container}
  docker start {container} >/dev/null
  echo "Update failed; the previous version is running again"
  exit 1
}}
docker run -d --name {container} --restart unless-stopped --network host --cap-add NET_ADMIN $device \\
  --env-file {directory}/node.env -v {directory}:/var/lib/pg-node {shlex.quote(image)} >/dev/null || restore
for _ in $(seq 30); do
  if [ -n "$(ss -Hltn "sport = :$port")" ]; then
    docker rm -f {container}-old >/dev/null 2>&1 || true
    echo "Node updated"
    exit 0
  fi
  sleep 1
done
docker logs --tail 30 {container}
restore
"""


async def upload_source(remote: Remote, container: str) -> str | None:
    """Send the bundled source in case no ready image can be downloaded."""
    if NODE_IMAGE:
        return None
    archive = f"/tmp/{container}.tar.gz"
    await remote.upload(archive, await asyncio.to_thread(NODE_SOURCE.read_bytes))
    return archive


def build_script(container: str, port: int | None, image: str, archive: str | None) -> str:
    """Shell script run as root on the server. All interpolated values are quoted."""
    directory = f"/var/lib/pg-nodes/{container}"
    quoted_image = shlex.quote(image)
    prepare = prepare_image_script(container, image, archive)
    # a failed install must not leave the private key behind or keep its port reserved
    leftovers = f"/tmp/{container}.cert /tmp/{container}.key /tmp/{container}.env /tmp/{container}.tar.gz"
    return f"""set -eu
exec 2>&1
failed() {{
  code=$?
  rm -f {leftovers} /tmp/{container}.image
  if [ "$code" != 0 ]; then
    docker rm -f {container} >/dev/null 2>&1 || true
    rm -rf {directory}
  fi
}}
trap failed EXIT
if ! command -v docker >/dev/null 2>&1; then
  echo "Installing Docker"
  command -v curl >/dev/null 2>&1 || (apt-get update && apt-get install -y curl)
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker >/dev/null 2>&1 || true
echo "Preparing node image (the first build takes a few minutes)"
{prepare}
modprobe tun >/dev/null 2>&1 || true
{net_tuning.SCRIPT}echo "net.ipv4.ip_forward=1" > /etc/sysctl.d/99-pg-node.conf
sysctl -q -w net.ipv4.ip_forward=1 || true
busy() {{ [ -n "$(ss -Hltn "sport = :$1")" ] || grep -qsx "SERVICE_PORT=$1" /var/lib/pg-nodes/*/node.env; }}
port={port or 62050}
if [ {1 if port else 0} -eq 1 ]; then
  if busy "$port"; then echo "Port $port is already in use"; exit 1; fi
else
  while busy "$port"; do port=$((port + 2)); done
fi
install -d -m 700 {directory}
mv /tmp/{container}.cert {directory}/ssl_cert.pem
mv /tmp/{container}.key {directory}/ssl_key.pem
mv /tmp/{container}.env {directory}/node.env
echo "SERVICE_PORT=$port" >> {directory}/node.env
chmod 600 {directory}/*
device=""
[ -e /dev/net/tun ] && device="--device /dev/net/tun"
docker run -d --name {container} --restart unless-stopped --network host --cap-add NET_ADMIN $device \\
  --env-file {directory}/node.env -v {directory}:/var/lib/pg-node {quoted_image} >/dev/null
for _ in $(seq 30); do
  if [ -n "$(ss -Hltn "sport = :$port")" ]; then echo "PG_NODE_PORT=$port"; exit 0; fi
  sleep 1
done
docker logs --tail 30 {container}
docker rm -f {container} >/dev/null
rm -rf {directory}
echo "Node did not start"
exit 1
"""


def cleanup_script(container: str) -> str:
    return f"docker rm -f {container} >/dev/null 2>&1; rm -rf /var/lib/pg-nodes/{container}; rm -f /tmp/{container}.*"


def check_source() -> None:
    if not NODE_IMAGE and not NODE_SOURCE.is_file():
        raise ValueError("Node source is missing; set NODE_INSTALL_IMAGE")


async def install_node(
    remote: Remote, db, address: str, request: ServerNodeCreate, admin: AdminDetails, job: Job
) -> tuple[int, str]:
    """Start a node container on the server and register it. Returns (node id, container name)."""
    operator = NodeOperation(operator_type=OperatorType.API)
    container = container_name(request.name)
    certificate, key = generate_certificate(address)
    api_key = str(uuid.uuid4())

    image = await asyncio.to_thread(current_image)
    archive = await upload_source(remote, container)

    environment = (
        f"API_KEY={api_key}\nSERVICE_PROTOCOL=grpc\nNODE_HOST=0.0.0.0\n"
        "SSL_CERT_FILE=/var/lib/pg-node/ssl_cert.pem\nSSL_KEY_FILE=/var/lib/pg-node/ssl_key.pem\n"
        "GENERATED_CONFIG_PATH=/var/lib/pg-node/generated/\n"
    )
    await remote.upload(f"/tmp/{container}.cert", certificate.encode())
    await remote.upload(f"/tmp/{container}.key", key.encode())
    await remote.upload(f"/tmp/{container}.env", environment.encode())

    output = await remote.run(
        build_script(container, request.port, image, archive), lambda line: jobs.add_line(job, line)
    )
    port = next(int(line.split("=")[1]) for line in output if line.startswith("PG_NODE_PORT="))

    jobs.add_line(job, "Adding the node to the panel")
    try:
        node = await operator.create_node(
            db,
            NodeCreate(
                name=request.name,
                address=address,
                port=port,
                api_port=port + 1,
                connection_type="grpc",
                server_ca=certificate,
                api_key=api_key,
                keep_alive=60,
                core_config_id=request.core_config_id,
            ),
            admin,
        )
    except Exception:
        await remote.run(cleanup_script(container))
        raise
    return node.id, container
