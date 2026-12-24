"""Network settings applied to servers the panel manages (nodes and tunnel ends)."""

_SETTINGS = (
    "net.core.default_qdisc=fq",
    "net.ipv4.tcp_congestion_control=bbr",
    "net.core.rmem_max=16777216",
    "net.core.wmem_max=16777216",
    "net.ipv4.tcp_rmem=4096 87380 16777216",
    "net.ipv4.tcp_wmem=4096 65536 16777216",
    "net.core.somaxconn=8192",
    "net.core.netdev_max_backlog=16384",
    "net.ipv4.tcp_fastopen=3",
    "net.ipv4.tcp_mtu_probing=1",
    "net.ipv4.tcp_slow_start_after_idle=0",
)

# unsupported keys are skipped: tuning must never make an installation fail
SCRIPT = (
    "modprobe tcp_bbr >/dev/null 2>&1 || true\n"
    "printf '%s\\n' "
    + " ".join(f"'{setting}'" for setting in _SETTINGS)
    + " >/etc/sysctl.d/99-pasarguard-net.conf\n"
    "sysctl -e -q -p /etc/sysctl.d/99-pasarguard-net.conf >/dev/null 2>&1 || true\n"
)
