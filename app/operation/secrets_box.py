"""Encrypts SSH passwords. The key is a file next to the data, never in the database or its backups."""

import os

from cryptography.fernet import Fernet, InvalidToken

from app.operation.state_dir import state_dir


def _fernet() -> Fernet:
    path = state_dir() / "secret.key"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as file:
                file.write(Fernet.generate_key())
        except FileExistsError:
            pass
    return Fernet(path.read_bytes().strip())


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt(value: str) -> str:
    try:
        return _fernet().decrypt(value.encode()).decode()
    except InvalidToken as exc:
        raise ValueError("The stored SSH password cannot be read with this panel's key; enter it again") from exc
