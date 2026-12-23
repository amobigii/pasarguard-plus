export const serviceCoreTypes = ['ssh', 'mtproto', 'ocserv', 'openvpn', 'ipsec'] as const
export type ServiceCoreType = (typeof serviceCoreTypes)[number]

export const serviceCoreLabels: Record<ServiceCoreType, string> = { ssh: 'SSH', mtproto: 'Telegram MTProto', ocserv: 'AnyConnect (ocserv)', openvpn: 'OpenVPN', ipsec: 'IKEv2 (IPsec)' }

export const isServiceCoreType = (type: unknown): type is ServiceCoreType => serviceCoreTypes.includes(type as ServiceCoreType)

/** Cores whose config is not an Xray document. */
export const isNonXrayCoreType = (type: unknown) => type === 'wg' || isServiceCoreType(type)

export function generateMTProtoSecret(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function createServiceCoreConfigJson(type: ServiceCoreType): string {
  const vpn = { listen: '', server_name: 'vpn.internal', ca_cert: '', server_cert: '', server_key: '', dns: ['1.1.1.1', '8.8.8.8'] }
  const configs: Record<ServiceCoreType, object> = {
    ssh: { tag: 'ssh', listen: '', ports: [2222], host_key: '', banner: '', max_sessions_per_user: 0, idle_timeout_seconds: 0, dial_timeout_seconds: 10, allow_private_networks: false, blocked_ports: [25] },
    mtproto: { tag: 'mtproto', listen: '', ports: [443], secret: generateMTProtoSecret(), domain: 'www.google.com', binary: '' },
    ocserv: { tag: 'ocserv', ports: [443], ...vpn, ipv4_network: '10.66.0.0/22', max_clients: 0, max_sessions_per_user: 0, disable_udp: false },
    openvpn: { tag: 'openvpn', ports: [1194], proto: 'udp', ...vpn, ipv4_network: '10.70.0.0/16' },
    ipsec: { tag: 'ikev2', ports: [500], ...vpn, ipv4_network: '10.72.0.0/16' },
  }
  return JSON.stringify(configs[type], null, 2)
}
