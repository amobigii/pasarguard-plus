# PasarGuard Plus

[فارسی](README-fa.md)

A proxy and VPN management panel with multiple cores, one-click node installation and a built-in tunnel.

## Features

- **Cores:** Xray, WireGuard, SSH, OpenVPN, AnyConnect (ocserv), IKEv2 and Telegram MTProto
- **Servers:** install nodes over SSH from the panel, run several nodes on one server, remove them completely
- **Tunnel:** connect a gateway server to an exit server over IPv4/IPv6 with UDP, TCP and GRE ([smartgre](https://github.com/amobigii/smartgre))
- **Backups:** download and restore the database, or send it to Telegram on a schedule
- **Updates:** update the panel from the dashboard
- **Management menu:** install, SSL, one-time owner token, firewall, BBR

## Install

On a Linux server (Debian or Ubuntu recommended), as root:

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/amobigii/pasarguard-plus/main/scripts/pasarguard.sh) install
```

The installer sets up Docker, builds the panel and prints its address and a **one-time token**.
Open the address, choose owner setup on the login page and paste the token. It is valid for 5 minutes.

## Manage

Run `pasarguard` for the menu, or use a command:

| Command | Action |
| --- | --- |
| `pasarguard token` | New one-time token (create or reset the owner) |
| `pasarguard update` | Update from this repository |
| `pasarguard status` / `logs` / `restart` | Service control |
| `pasarguard ssl` / `port` / `path` | Access settings |
| `pasarguard backup` / `restore` | Database backup |
| `pasarguard web-updates on` | Allow updates from the dashboard |
| `pasarguard uninstall` | Remove |

## Nodes and tunnels

- **Nodes > Servers:** add a server with its SSH password, choose its roles (VPN cores, tunnel or both) and install nodes on it.
- **Tunnels:** pick the gateway and exit servers, the input and output ports, IP versions and protocols.

## Important notes

- The tunnel is **not encrypted or authenticated**. Carry only encrypted traffic through it.
- Nodes on the same server need cores with different ports. One server can run only one IKEv2 core.
- SSH passwords are stored encrypted. The key is not part of backups, so enter them again after moving the panel.
- Enabling updates from the dashboard lets the panel owner run code on the server as root.

## License

AGPL-3.0, see [LICENSE](LICENSE). Based on [PasarGuard](https://github.com/PasarGuard/panel).
