"""Run root scripts on a managed server over SSH."""

import secrets
import shlex
from collections.abc import Callable
from contextlib import asynccontextmanager

import asyncssh


class Remote:
    def __init__(self, connection: asyncssh.SSHClientConnection, username: str, password: str):
        self.connection = connection
        self.root = username == "root"
        self.password = password

    @property
    def host_key(self) -> str:
        return self.connection.get_server_host_key().get_fingerprint()

    async def upload(self, path: str, content: bytes) -> None:
        attributes = asyncssh.SFTPAttrs(permissions=0o600)
        async with self.connection.start_sftp_client() as sftp, sftp.open(path, "wb", attributes) as file:
            await file.write(content)

    async def run(self, script: str, on_line: Callable[[str], None] | None = None) -> list[str]:
        """Run a shell script as root and return its output. Raises on a non zero exit status."""
        path = f"/tmp/pg-{secrets.token_hex(8)}.sh"
        # the script removes itself, it may hold configuration
        await self.upload(path, f"rm -f {path}\n{script}".encode())
        command = f"sh {shlex.quote(path)}"
        if not self.root:
            command = f"sudo -S -p '' {command}"
        output: list[str] = []
        async with self.connection.create_process(command, stderr=asyncssh.STDOUT, errors="replace") as process:
            if not self.root:
                process.stdin.write(self.password + "\n")
            process.stdin.write_eof()
            async for line in process.stdout:
                line = line.rstrip()
                output.append(line)
                if on_line:
                    on_line(line)
            await process.wait()
        if process.exit_status != 0:
            raise RuntimeError("\n".join(output[-5:]) or f"remote script failed with status {process.exit_status}")
        return output


@asynccontextmanager
async def connect(address: str, port: int, username: str, password: str, host_key: str = ""):
    """``host_key`` is the fingerprint seen at first contact; the password is only sent to that server."""

    class Client(asyncssh.SSHClient):
        def validate_host_public_key(self, host, addr, port_, key):
            return not host_key or key.get_fingerprint() == host_key

    async with asyncssh.connect(
        address,
        port=port,
        username=username,
        password=password,
        client_keys=None,
        known_hosts=([], [], []),  # nothing is trusted in advance: validate_host_public_key decides
        client_factory=Client,
        connect_timeout=20,
        keepalive_interval=30,
    ) as connection:
        yield Remote(connection, username, password)
