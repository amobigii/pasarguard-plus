"""Managed servers: add them, install and remove nodes on them, remove them."""

from sqlalchemy import delete, or_, select

from app.db import GetDB
from app.db.crud.node import get_node, get_node_by_id
from app.db.models import ManagedServer, Node, ServerNode, Tunnel
from app.models.admin import AdminDetails
from app.models.server import (
    Job,
    ManagedNode,
    ServerCreate,
    ServerNodeCreate,
    ServerNodeInfo,
    ServerResponse,
    ServerUpdate,
)
from app.operation import OperatorType, jobs, node_install, secrets_box, ssh
from app.operation.node import NodeOperation


def connect(server: ManagedServer):
    return ssh.connect(
        server.address,
        server.ssh_port,
        server.ssh_username,
        secrets_box.decrypt(server.ssh_password),
        server.host_key,
    )


async def get_server(db, server_id: int) -> ManagedServer:
    server = await db.get(ManagedServer, server_id)
    if server is None:
        raise LookupError("Server not found")
    return server


async def list_servers(db) -> list[ServerResponse]:
    servers = (await db.execute(select(ManagedServer).order_by(ManagedServer.id))).scalars().all()
    rows = await db.execute(
        select(ServerNode.server_id, Node.id, Node.name, Node.port).join(Node, Node.id == ServerNode.node_id)
    )
    nodes: dict[int, list[ServerNodeInfo]] = {}
    for server_id, node_id, name, port in rows:
        nodes.setdefault(server_id, []).append(ServerNodeInfo(node_id=node_id, name=name, port=port))
    result = []
    for server in servers:
        response = ServerResponse.model_validate(server)
        response.nodes = nodes.get(server.id, [])
        result.append(response)
    return result


async def add_server(db, request: ServerCreate) -> Job:
    """Check the SSH login, remember the server's host key and store the encrypted password."""
    if (await db.execute(select(ManagedServer.id).where(ManagedServer.name == request.name))).first():
        raise ValueError(f'Server "{request.name}" already exists')
    if jobs.is_running(request.name):
        raise ValueError("This server is already being added")

    async def work(job: Job):
        password = request.ssh_password.get_secret_value()
        jobs.add_line(job, f"Connecting to {request.address}:{request.ssh_port}")
        async with ssh.connect(request.address, request.ssh_port, request.ssh_username, password) as remote:
            host_key = remote.host_key
            jobs.add_line(job, f"Server key: {host_key}")
            await remote.run("id -u | grep -qx 0")
        async with GetDB() as session:
            values = request.model_dump(exclude={"ssh_password"})
            session.add(ManagedServer(**values, ssh_password=secrets_box.encrypt(password), host_key=host_key))
            await session.commit()

    return jobs.start(request.name, work)


async def update_server(db, server_id: int, request: ServerUpdate) -> None:
    server = await get_server(db, server_id)
    if not (request.role_vpn or request.role_tunnel):
        raise ValueError("Choose at least one role")
    in_tunnel = await db.execute(
        select(Tunnel.id).where(or_(Tunnel.gateway_server_id == server_id, Tunnel.exit_server_id == server_id))
    )
    if not request.role_tunnel and in_tunnel.first():
        raise ValueError("Delete this server's tunnels first")
    server.role_vpn, server.role_tunnel = request.role_vpn, request.role_tunnel
    server.address_v6 = request.address_v6
    if request.ssh_password and request.ssh_password.get_secret_value():
        server.ssh_password = secrets_box.encrypt(request.ssh_password.get_secret_value())
    await db.commit()


async def add_node(db, server_id: int, request: ServerNodeCreate, admin: AdminDetails) -> Job:
    server = await get_server(db, server_id)
    if not server.role_vpn:
        raise ValueError("This server does not have the VPN role")
    node_install.check_source()
    await NodeOperation(operator_type=OperatorType.API).get_validated_core_config(db, request.core_config_id)
    if await get_node(db, request.name) or jobs.is_running(request.name):
        raise ValueError(f'Node "{request.name}" already exists')

    async def work(job: Job):
        async with GetDB() as session:
            target = await get_server(session, server_id)
            jobs.add_line(job, f"Connecting to {target.address}")
            async with connect(target) as remote:
                node_id, container = await node_install.install_node(
                    remote, session, target.address, request, admin, job
                )
            image = node_install.current_image()
            session.add(ServerNode(node_id=node_id, server_id=server_id, container=container, image=image))
            await session.commit()

    return jobs.start(request.name, work)


async def managed_nodes(db) -> list[ManagedNode]:
    """Nodes the panel installed, and whether a newer node image is available for each."""
    try:
        current = node_install.current_image()
    except OSError:
        current = ""
    links = (await db.execute(select(ServerNode))).scalars().all()
    return [
        ManagedNode(node_id=link.node_id, server_id=link.server_id, outdated=bool(current) and link.image != current)
        for link in links
    ]


async def update_node(db, server_id: int, node_id: int) -> Job:
    server = await get_server(db, server_id)
    link = await db.get(ServerNode, node_id)
    if link is None or link.server_id != server_id:
        raise LookupError("Node not found on this server")
    node_install.check_source()
    node = await get_node_by_id(db, node_id)
    name = f"update {node.name}"
    if jobs.is_running(name):
        raise ValueError("This node is already being updated")
    address, container = server.address, link.container

    async def work(job: Job):
        image = node_install.current_image()
        async with GetDB() as session:
            target = await get_server(session, server_id)
            jobs.add_line(job, f"Connecting to {address}")
            async with connect(target) as remote:
                archive = await node_install.upload_source(remote, container)
                await remote.run(
                    node_install.update_script(container, image, archive), lambda line: jobs.add_line(job, line)
                )
            updated = await session.get(ServerNode, node_id)
            updated.image = image
            await session.commit()

    return jobs.start(name, work)


async def _remove_panel_node(db, node_id: int, admin: AdminDetails) -> None:
    await db.execute(delete(ServerNode).where(ServerNode.node_id == node_id))
    await db.commit()
    if await get_node_by_id(db, node_id):
        await NodeOperation(operator_type=OperatorType.API).remove_node(db, node_id, admin)


async def remove_node(db, server_id: int, node_id: int, admin: AdminDetails, force: bool = False) -> None:
    """Delete the container and its data from the server, then the node from the panel.

    ``force`` only forgets the node, for a server that is gone.
    """
    server = await get_server(db, server_id)
    link = await db.get(ServerNode, node_id)
    if link is None or link.server_id != server_id:
        raise LookupError("Node not found on this server")
    if not force:
        async with connect(server) as remote:
            await remote.run(node_install.cleanup_script(link.container))
    await _remove_panel_node(db, node_id, admin)


async def remove_server(db, server_id: int, admin: AdminDetails, force: bool = False) -> None:
    server = await get_server(db, server_id)
    tunnels = await db.execute(
        select(Tunnel.id).where(or_(Tunnel.gateway_server_id == server_id, Tunnel.exit_server_id == server_id))
    )
    if tunnels.first():
        raise ValueError("Delete this server's tunnels first")
    links = (await db.execute(select(ServerNode.node_id).where(ServerNode.server_id == server_id))).scalars().all()
    for node_id in links:
        await remove_node(db, server_id, node_id, admin, force)
    await db.delete(server)
    await db.commit()
