import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { errorMessage } from '@/features/maintenance/error-message'
import { useGetCoresSimple } from '@/service/api'
import { fetcher } from '@/service/http'
import { useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { updateManagedNode, useNodeReleases } from '@/hooks/use-node-releases'
import { JobLog, useJob, useServers, type Server } from './api'
import { Field, Select, Tick } from './fields'

const useRefresh = () => {
  const queryClient = useQueryClient()
  return () => {
    queryClient.invalidateQueries({ queryKey: ['/api/servers'] })
    queryClient.invalidateQueries({ queryKey: ['/api/nodes'] })
  }
}

const emptyServer = { name: '', address: '', address_v6: '', ssh_port: '22', ssh_username: 'root', ssh_password: '', role_vpn: true, role_tunnel: false }

function AddServer() {
  const { t } = useTranslation()
  const [values, setValues] = useState(emptyServer)
  const set = (patch: Partial<typeof emptyServer>) => setValues(current => ({ ...current, ...patch }))
  const [open, setOpen] = useState(false)
  const refresh = useRefresh()
  const { job, start, reset, running } = useJob(() => {
    refresh()
    toast.success(t('servers.done'))
    setOpen(false)
    setValues(emptyServer)
    reset()
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" className="gap-2">
          <Plus className="h-4 w-4" />
          {t('servers.add')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('servers.add')}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('servers.name')} value={values.name} onChange={name => set({ name })} />
          <Field label={t('servers.address')} value={values.address} onChange={address => set({ address })} />
          <Field label={t('servers.addressV6')} value={values.address_v6} onChange={address_v6 => set({ address_v6 })} />
          <Field label={t('servers.sshPort')} type="number" value={values.ssh_port} onChange={ssh_port => set({ ssh_port })} />
          <Field label={t('servers.sshUser')} value={values.ssh_username} onChange={ssh_username => set({ ssh_username })} />
          <Field label={t('servers.sshPassword')} type="password" value={values.ssh_password} onChange={ssh_password => set({ ssh_password })} />
        </div>
        <div className="flex flex-wrap gap-4">
          <Tick label={t('servers.roleVpn')} checked={values.role_vpn} onChange={role_vpn => set({ role_vpn })} />
          <Tick label={t('servers.roleTunnel')} checked={values.role_tunnel} onChange={role_tunnel => set({ role_tunnel })} />
        </div>
        <JobLog job={job} />
        <Button
          type="button"
          disabled={running || !values.name || !values.address || !values.ssh_password || !(values.role_vpn || values.role_tunnel)}
          onClick={() => start('/api/servers', { ...values, ssh_port: Number(values.ssh_port) })}
        >
          {t('servers.add')}
        </Button>
      </DialogContent>
    </Dialog>
  )
}

function AddNode({ server }: { server: Server }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [values, setValues] = useState({ name: '', port: '', core: '' })
  const cores = useGetCoresSimple(undefined, { query: { enabled: open } }).data?.cores ?? []
  const refresh = useRefresh()
  const { job, start, reset, running } = useJob(() => {
    refresh()
    toast.success(t('servers.done'))
    setOpen(false)
    setValues({ name: '', port: '', core: '' })
    reset()
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="gap-2">
          <Plus className="h-4 w-4" />
          {t('servers.addNode')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {t('servers.addNode')}: {server.name}
          </DialogTitle>
        </DialogHeader>
        <Field label={t('servers.nodeName')} value={values.name} onChange={name => setValues({ ...values, name })} />
        <Field label={t('servers.nodePort')} type="number" value={values.port} onChange={port => setValues({ ...values, port })} />
        <Select label={t('servers.core')} value={values.core || String(cores[0]?.id ?? '')} onChange={core => setValues({ ...values, core })} options={cores.map(core => [String(core.id), core.name])} />
        <JobLog job={job} />
        <Button
          type="button"
          disabled={running || !values.name}
          onClick={() =>
            start(`/api/servers/${server.id}/nodes`, { name: values.name, port: values.port ? Number(values.port) : null, core_config_id: Number(values.core || cores[0]?.id || 1) })
          }
        >
          {t('servers.install')}
        </Button>
      </DialogContent>
    </Dialog>
  )
}

function ServerCard({ server }: { server: Server }) {
  const { t } = useTranslation()
  const refresh = useRefresh()
  const [busy, setBusy] = useState(false)
  const [v6, setV6] = useState(server.address_v6)
  const [password, setPassword] = useState('')
  const { managed, isOutdated } = useNodeReleases()

  const call = async (url: string, method: 'PUT' | 'DELETE', body?: Record<string, unknown>) => {
    setBusy(true)
    try {
      await fetcher(url, { method, body })
      toast.success(t('servers.done'))
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      refresh()
      setBusy(false)
    }
  }

  // Deleting cleans the server; when it cannot be reached the person can choose to only forget it
  const remove = async (url: string, name: string) => {
    if (!window.confirm(t('servers.confirmDelete', { name }))) return
    setBusy(true)
    try {
      await fetcher(url, { method: 'DELETE' })
      toast.success(t('servers.done'))
    } catch (error) {
      if (window.confirm(`${errorMessage(error)}\n\n${t('servers.confirmForce')}`)) await call(`${url}?force=true`, 'DELETE')
    } finally {
      refresh()
      setBusy(false)
    }
  }

  const save = (patch: Partial<Server>) =>
    call(`/api/servers/${server.id}`, 'PUT', {
      role_vpn: server.role_vpn,
      role_tunnel: server.role_tunnel,
      address_v6: v6.trim(),
      ssh_password: password || null,
      ...patch,
    })

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="min-w-0 truncate">
          {server.name}
          <span className="text-muted-foreground ms-2 text-sm font-normal" dir="ltr">
            {server.address}
          </span>
        </CardTitle>
        <Button type="button" variant="ghost" size="icon" aria-label={t('servers.delete')} disabled={busy} onClick={() => remove(`/api/servers/${server.id}`, server.name)}>
          <Trash2 className="text-destructive h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-4">
          <Tick label={t('servers.roleVpn')} checked={server.role_vpn} onChange={role_vpn => save({ role_vpn })} />
          <Tick label={t('servers.roleTunnel')} checked={server.role_tunnel} onChange={role_tunnel => save({ role_tunnel })} />
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label={t('servers.addressV6')} value={v6} onChange={setV6} />
          <Field label={t('servers.newPassword')} type="password" value={password} onChange={setPassword} />
          <Button type="button" variant="outline" disabled={busy} onClick={() => save({})}>
            {t('servers.save')}
          </Button>
        </div>
        {server.nodes.map(node => (
          <div key={node.node_id} className="bg-muted flex items-center justify-between rounded-md px-3 py-1.5 text-sm">
            <span>
              {node.name} <span dir="ltr">:{node.port}</span>
            </span>
            <Button
              type="button"
              variant={isOutdated(node.node_id) ? 'default' : 'ghost'}
              size="sm"
              className="ms-auto"
              disabled={busy}
              onClick={async () => {
                const link = managed(node.node_id)
                if (!link || !window.confirm(t('panelUpdate.nodeConfirm', { name: node.name }))) return
                setBusy(true)
                await updateManagedNode(link, { loading: t('nodeModal.updatingNode'), success: t('nodeModal.updateNodeSuccess') })
                setBusy(false)
              }}
            >
              {t('panelUpdate.start')}
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label={t('servers.delete')} disabled={busy} onClick={() => remove(`/api/servers/${server.id}/nodes/${node.node_id}`, node.name)}>
              <Trash2 className="text-destructive h-4 w-4" />
            </Button>
          </div>
        ))}
        {server.role_vpn && <AddNode server={server} />}
      </CardContent>
    </Card>
  )
}

export default function ServersPage() {
  const { t } = useTranslation()
  const { data, error } = useServers()
  return (
    <div className="flex w-full flex-col gap-4 p-4">
      <div className="flex justify-end">
        <AddServer />
      </div>
      {error && <p className="text-destructive text-sm">{errorMessage(error)}</p>}
      {data?.length === 0 && <p className="text-muted-foreground text-center text-sm">{t('servers.empty')}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {data?.map(server => (
          <ServerCard key={`${server.id}-${server.address_v6}`} server={server} />
        ))}
      </div>
    </div>
  )
}
