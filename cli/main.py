#!/usr/bin/env python3
"""PasarGuard CLI"""

import asyncio

import typer

from cli import console
from cli.admin import generate_temp_key
from cli.backup import create_backup_file, restore_backup_file

app = typer.Typer(
    name="PasarGuard",
    help="PasarGuard CLI",
    add_completion=False,
    rich_markup_mode="rich",
)


@app.command("generate-temp-key")
def cmd_generate_temp_key():
    """Generate a one-time temp key for owner setup (create/reset/delete)."""
    generate_temp_key()


@app.command()
def backup(path: str):
    """Write a database backup to PATH."""
    asyncio.run(create_backup_file(path))


@app.command()
def restore(path: str):
    """Replace the database with the backup at PATH. Restart the panel afterwards."""
    try:
        rows = asyncio.run(restore_backup_file(path))
    except ValueError as exc:
        console.print(f"[bold red]{exc}[/bold red]")
        raise typer.Exit(1) from exc
    console.print(f"Restored {rows} rows. Restart the panel.")


@app.command("export-original")
def export_original_command(path: str):
    """Write an SQLite database for the original PasarGuard to PATH."""
    from pathlib import Path

    from app.operation.original import export_original

    asyncio.run(export_original(Path(path)))
    console.print(f"Saved {path}")


@app.command()
def version():
    """Show PasarGuard version."""
    from app import __version__

    console.print(f"[bold blue]PasarGuard[/bold blue] version [bold green]{__version__}[/bold green]")


if __name__ == "__main__":
    app()
