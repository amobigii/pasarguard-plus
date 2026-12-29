"""Fail loudly if the installed node bridge cannot drive every core the panel offers."""

from PasarGuardNodeBridge import create_proxy
from PasarGuardNodeBridge.common import service_pb2

BACKENDS = {"XRAY": 0, "WIREGUARD": 1, "SSH": 2, "OPENVPN": 3, "OCSERV": 4, "IPSEC": 5, "MTPROTO": 6}

installed = dict(service_pb2.BackendType.items())
assert installed == BACKENDS, f"node bridge backends are {installed}"
proxy = create_proxy(ssh_password="password1", openvpn_password="password2", ocserv_password="password3", ipsec_password="password4")
assert (proxy.ssh.password, proxy.openvpn.password, proxy.ocserv.password, proxy.ipsec.password) == (
    "password1",
    "password2",
    "password3",
    "password4",
)
print("node bridge supports all cores")
