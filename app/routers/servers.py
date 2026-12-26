"""Managed servers and tunnels. Owner only: these actions run as root on remote servers."""

from functools import wraps

import asyncssh
from fastapi import APIRouter, Depends, HTTPException, status

from app.db import AsyncSession, get_db
from app.models.admin import AdminDetails
from app.models.server import (
    Job,
    ManagedNode,
    ServerCreate,
    ServerNodeCreate,
    ServerResponse,
    ServerUpdate,
    TunnelCreate,
    TunnelResponse,
    TunnelSample,
    TunnelStatus,
)
from app.operation import jobs, server, tunnel, tunnel_monitor
from app.utils import responses
from app.utils.logger import get_logger

from .authentication import require_owner

logger = get_logger("servers")
router = APIRouter(tags=["Servers"], prefix="/api", responses={401: responses._401, 403: responses._403})


def errors(endpoint):
    """Turn operation errors into HTTP answers."""

    @wraps(endpoint)
    async def wrapper(*args, **kwargs):
        try:
            return await endpoint(*args, **kwargs)
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except (OSError, RuntimeError, TimeoutError, asyncssh.Error) as exc:
            raise HTTPException(status_code=502, detail=f"Server error: {str(exc)[:400]}") from exc

    return wrapper


@router.get("/servers", response_model=list[ServerResponse])
async def list_servers(db: AsyncSession = Depends(get_db), _: AdminDetails = Depends(require_owner)):
    return await server.list_servers(db)


@router.post("/servers", response_model=Job, status_code=status.HTTP_202_ACCEPTED)
@errors
async def add_server(
    request: ServerCreate, db: AsyncSession = Depends(get_db), admin: AdminDetails = Depends(require_owner)
):
    logger.warning(f'Server "{request.name}" added by "{admin.username}"')
    return await server.add_server(db, request)


@router.put("/servers/{server_id}", status_code=status.HTTP_204_NO_CONTENT)
@errors
async def update_server(
    server_id: int,
    request: ServerUpdate,
    db: AsyncSession = Depends(get_db),
    _: AdminDetails = Depends(require_owner),
):
    await server.update_server(db, server_id, request)


@router.delete("/servers/{server_id}", status_code=status.HTTP_204_NO_CONTENT)
@errors
async def remove_server(
    server_id: int,
    force: bool = False,
    db: AsyncSession = Depends(get_db),
    admin: AdminDetails = Depends(require_owner),
):
    await server.remove_server(db, server_id, admin, force)


@router.post("/servers/{server_id}/nodes", response_model=Job, status_code=status.HTTP_202_ACCEPTED)
@errors
async def add_node(
    server_id: int,
    request: ServerNodeCreate,
    db: AsyncSession = Depends(get_db),
    admin: AdminDetails = Depends(require_owner),
):
    return await server.add_node(db, server_id, request, admin)


@router.delete("/servers/{server_id}/nodes/{node_id}", status_code=status.HTTP_204_NO_CONTENT)
@errors
async def remove_node(
    server_id: int,
    node_id: int,
    force: bool = False,
    db: AsyncSession = Depends(get_db),
    admin: AdminDetails = Depends(require_owner),
):
    await server.remove_node(db, server_id, node_id, admin, force)


@router.get("/server-jobs/{job_id}", response_model=Job)
async def job_status(job_id: str, _: AdminDetails = Depends(require_owner)):
    if job := jobs.get_job(job_id):
        return job
    raise HTTPException(status_code=404, detail="Job not found")


@router.get("/tunnels", response_model=list[TunnelResponse])
async def list_tunnels(db: AsyncSession = Depends(get_db), _: AdminDetails = Depends(require_owner)):
    return await tunnel.list_tunnels(db)


@router.post("/tunnels", response_model=Job, status_code=status.HTTP_202_ACCEPTED)
@errors
async def create_tunnel(
    request: TunnelCreate, db: AsyncSession = Depends(get_db), admin: AdminDetails = Depends(require_owner)
):
    logger.warning(f'Tunnel "{request.name}" created by "{admin.username}"')
    return await tunnel.create_tunnel(db, request)


@router.get("/tunnels/{tunnel_id}/status", response_model=TunnelStatus)
@errors
async def tunnel_status(tunnel_id: int, db: AsyncSession = Depends(get_db), _: AdminDetails = Depends(require_owner)):
    return await tunnel.tunnel_status(db, tunnel_id)


@router.post("/tunnels/{tunnel_id}/restart", status_code=status.HTTP_204_NO_CONTENT)
@errors
async def restart_tunnel(tunnel_id: int, db: AsyncSession = Depends(get_db), _: AdminDetails = Depends(require_owner)):
    await tunnel.redeploy(db, tunnel_id)


@router.delete("/tunnels/{tunnel_id}", status_code=status.HTTP_204_NO_CONTENT)
@errors
async def remove_tunnel(
    tunnel_id: int,
    force: bool = False,
    db: AsyncSession = Depends(get_db),
    _: AdminDetails = Depends(require_owner),
):
    await tunnel.remove_tunnel(db, tunnel_id, force)


@router.get("/tunnels/{tunnel_id}/history", response_model=list[TunnelSample])
async def tunnel_history(tunnel_id: int, _: AdminDetails = Depends(require_owner)):
    """One sample a minute for up to two hours, kept in memory."""
    return tunnel_monitor.history(tunnel_id)


@router.get("/managed-nodes", response_model=list[ManagedNode])
async def managed_nodes(db: AsyncSession = Depends(get_db), _: AdminDetails = Depends(require_owner)):
    return await server.managed_nodes(db)


@router.post("/servers/{server_id}/nodes/{node_id}/update", response_model=Job, status_code=status.HTTP_202_ACCEPTED)
@errors
async def update_node(
    server_id: int, node_id: int, db: AsyncSession = Depends(get_db), admin: AdminDetails = Depends(require_owner)
):
    logger.warning(f'Node {node_id} update started by "{admin.username}"')
    return await server.update_node(db, server_id, node_id)
