import PageHeader from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { errorMessage } from '@/features/maintenance/error-message'
import { fetcher } from '@/service/http'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { JobLog, useJob, useServers, type Server } from './api'
import { Field, Select, Tick } from './fields'
import { TunnelMonitor } from './tunnel-monitor'

interface Forward {
  listen_port: number
  target_port: number
  protocol: string
}

interface Tunnel {
  id: number
  name: string
  gateway_server_id: number
  exit_server_id: number
  paths: string
  forwards: Forward[]
  protection: string
}

interface Side {
  reachable: boolean
  running: boolean
  paths: string[]
  error: string
}

const emptyRow = { listen: '', target: '', protocol: 'tcp' }
const empty = { name: '', gateway: '', exit: '', ipv4: true, ipv6: false, gre: true, udp: true, tcp: false, mtu: '1320', protection: 'none' }

function AddTunnel({ servers }: { servers: Server[] }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [values, setValues] = useState(empty)
  const [rows, setRows] = useState([emptyRow])
  const set = (patch: Partial<typeof empty>) => setValues(current => ({ ...current, ...patch }))
  const [open, setOpen] = useState(false)
  const { job, start, reset, running } = useJob(() => {
    queryClient.invalidateQueries({ queryKey: ['/api/tunnels'] })
    toast.success(t('servers.done'))
    setOpen(false)
    setValues(empty)
    setRows([emptyRow])
    reset()
  })
  const options: [string, string][] = [['', '—'], ...servers.filter(s => s.role_tunnel).map(s => [String(s.id), s.name] as [string, string])]
  const complete =
    values.name && values.gateway && values.exit && values.gateway !== values.exit && (values.ipv4 || values.ipv6) && (values.gre || values.udp || values.tcp) && rows.every(row => row.listen)

  const submit = () =>
    start('/api/tunnels', {
      name: values.name,
      gateway_server_id: Number(values.gateway),
      exit_server_id: Number(values.exit),
      ipv4: values.ipv4,
      ipv6: values.ipv6,
      gre: values.gre,
      udp: values.udp,
      tcp: values.tcp,
      mtu: Number(values.mtu),
      protection: values.protection,
      forwards: rows.map(row => ({ listen_port: Number(row.listen), target_port: Number(row.target || row.listen), protocol: row.protocol })),
    })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" className="gap-2">
          <Plus className="h-4 w-4" />
          {t('tunnels.add')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('tunnels.add')}</DialogTitle>
          <DialogDescription>{t('tunnels.warning')}</DialogDescription>
        </DialogHeader>
        <Field label={t('tunnels.name')} value={values.name} onChange={name => set({ name: name.toLowerCase() })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label={t('tunnels.gateway')} value={values.gateway} onChange={gateway => set({ gateway })} options={options} />
          <Select label={t('tunnels.exit')} value={values.exit} onChange={exit => set({ exit })} options={options} />
        </div>
        <div className="flex flex-wrap gap-4">
          <Tick label="IPv4" checked={values.ipv4} onChange={ipv4 => set({ ipv4 })} />
          <Tick label="IPv6" checked={values.ipv6} onChange={ipv6 => set({ ipv6 })} />
        </div>
        <div className="flex flex-wrap gap-4">
          <Tick label="UDP" checked={values.udp} onChange={udp => set({ udp })} />
          <Tick label="TCP" checked={values.tcp} onChange={tcp => set({ tcp })} />
          <Tick label="GRE (47)" checked={values.gre} onChange={gre => set({ gre })} />
        </div>
        <Select
          label={t('tunnels.protection')}
          value={values.protection}
          onChange={protection => set({ protection })}
          options={[
            ['none', t('tunnels.noProtection')],
            ['wireguard', 'WireGuard (ChaCha20)'],
            ['openvpn', 'OpenVPN (AES-256-GCM)'],
          ]}
        />
        {rows.map((row, index) => {
          const change = (patch: Partial<typeof emptyRow>) => setRows(rows.map((item, i) => (i === index ? { ...item, ...patch } : item)))
          return (
            <div key={index} className="grid grid-cols-[1fr_1fr_auto_auto] items-end gap-2">
              <Field label={t('tunnels.listenPort')} type="number" value={row.listen} onChange={listen => change({ listen })} />
              <Field label={t('tunnels.targetPort')} type="number" value={row.target} onChange={target => change({ target })} />
              <Select
                label={t('tunnels.protocol')}
                value={row.protocol}
                onChange={protocol => change({ protocol })}
                options={[
                  ['tcp', 'TCP'],
                  ['udp', 'UDP'],
                  ['both', 'TCP+UDP'],
                ]}
              />
              <Button type="button" variant="ghost" size="icon" aria-label={t('servers.delete')} disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, i) => i !== index))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          )
        })}
        <Button type="button" variant="outline" size="sm" onClick={() => setRows([...rows, emptyRow])}>
          {t('tunnels.addPort')}
        </Button>
        <Field label="MTU" type="number" value={values.mtu} onChange={mtu => set({ mtu })} />
        <JobLog job={job} />
        <Button type="button" disabled={running || !complete} onClick={submit}>
          {t('tunnels.add')}
        </Button>
      </DialogContent>
    </Dialog>
  )
}

function TunnelCard({ tunnel, servers }: { tunnel: Tunnel; servers: Server[] }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const name = (id: number) => servers.find(s => s.id === id)?.name ?? String(id)
  const status = useQuery({
    queryKey: ['/api/tunnels', tunnel.id, 'status'],
    queryFn: () => fetcher<{ gateway: Side; exit: Side }>(`/api/tunnels/${tunnel.id}/status`),
    enabled: show,
    refetchInterval: show ? 5000 : false,
  })

  const call = async (url: string, method: 'POST' | 'DELETE') => {
    setBusy(true)
    try {
      await fetcher(url, { method })
      toast.success(t('servers.done'))
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    } finally {
      queryClient.invalidateQueries({ queryKey: ['/api/tunnels'] })
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!window.confirm(t('servers.confirmDelete', { name: tunnel.name }))) return
    if (!(await call(`/api/tunnels/${tunnel.id}`, 'DELETE')) && window.confirm(t('servers.confirmForce'))) await call(`/api/tunnels/${tunnel.id}?force=true`, 'DELETE')
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle>
          {tunnel.name}
          <span className="text-muted-foreground ms-2 text-sm font-normal">
            {name(tunnel.gateway_server_id)} ⇄ {name(tunnel.exit_server_id)}
          </span>
        </CardTitle>
        <Button type="button" variant="ghost" size="icon" aria-label={t('servers.delete')} disabled={busy} onClick={remove}>
          <Trash2 className="text-destructive h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div dir="ltr" className="flex flex-wrap gap-1.5">
          {tunnel.protection !== 'none' && (
            <span className="bg-primary/15 text-primary rounded-md px-2 py-0.5 text-xs">🔒 {tunnel.protection === 'wireguard' ? 'WireGuard' : 'OpenVPN'}</span>
          )}
          {tunnel.paths.split(',').map(path => (
            <span key={path} className="bg-muted rounded-md px-2 py-0.5 text-xs">
              {path}
            </span>
          ))}
        </div>
        <p dir="ltr">{tunnel.forwards.map(f => `${f.listen_port} → ${f.target_port}/${f.protocol}`).join(' , ')}</p>
        <TunnelMonitor tunnelId={tunnel.id} />
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setShow(!show)}>
            {t('tunnels.status')}
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => call(`/api/tunnels/${tunnel.id}/restart`, 'POST')}>
            {t('tunnels.restart')}
          </Button>
        </div>
        {show && status.data && (
          <pre dir="ltr" className="bg-muted overflow-auto rounded-md p-2 text-xs">
            {(['gateway', 'exit'] as const)
              .map(side => {
                const value = status.data[side]
                return [`${side}: ${value.reachable ? (value.running ? 'running' : 'stopped') : value.error}`, ...value.paths.map(path => `  ${path}`)].join('\n')
              })
              .join('\n')}
          </pre>
        )}
      </CardContent>
    </Card>
  )
}

export default function TunnelsPage() {
  const { t } = useTranslation()
  const servers = useServers().data ?? []
  const { data, error } = useQuery({ queryKey: ['/api/tunnels'], queryFn: () => fetcher<Tunnel[]>('/api/tunnels') })
  return (
    <div className="flex w-full flex-col gap-4 pb-4">
      <PageHeader title="tunnels.title" description="tunnels.description" />
      <div className="flex justify-end px-4">
        <AddTunnel servers={servers} />
      </div>
      {error && <p className="text-destructive text-sm">{errorMessage(error)}</p>}
      {data?.length === 0 && <p className="text-muted-foreground text-center text-sm">{t('tunnels.empty')}</p>}
      <div className="grid gap-4 px-4 lg:grid-cols-2">
        {data?.map(tunnel => (
          <TunnelCard key={tunnel.id} tunnel={tunnel} servers={servers} />
        ))}
      </div>
    </div>
  )
}
