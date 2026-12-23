import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { generateMTProtoSecret, type ServiceCoreType } from '@/features/nodes/forms/service-core'
import { RefreshCcw } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

interface Props {
  type: ServiceCoreType
  /** The core config as the JSON text shown in the editor. */
  value: string
  onChange: (value: string) => void
}

const parsePorts = (text: string) =>
  text
    .split(/[\s,،]+/)
    .filter(Boolean)
    .map(Number)
    .filter(port => Number.isInteger(port))

export function ServiceCoreFields({ type, value, onChange }: Props) {
  const { t } = useTranslation()
  const id = useId()
  let config: Record<string, unknown>
  try {
    config = JSON.parse(value)
  } catch {
    return <p className="text-destructive text-sm">{t('serviceCore.invalidJson')}</p>
  }

  const set = (key: string, next: unknown) => onChange(JSON.stringify({ ...config, [key]: next }, null, 2))

  const text = (key: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={id + key}>{t(`serviceCore.${key}`)}</Label>
      <Input id={id + key} dir="ltr" {...props} value={String(config[key] ?? '')} onChange={e => set(key, e.target.value)} />
    </div>
  )
  const number = (key: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={id + key}>{t(`serviceCore.${key}`)}</Label>
      <Input id={id + key} dir="ltr" type="number" min={0} value={String(config[key] ?? '')} onChange={e => set(key, e.target.value === '' ? undefined : Number(e.target.value))} />
    </div>
  )
  const ports = (key: string) => {
    const current = Array.isArray(config[key]) ? (config[key] as number[]).join(', ') : ''
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id + key}>{t(`serviceCore.${key}`)}</Label>
        <Input key={current} id={id + key} dir="ltr" inputMode="numeric" defaultValue={current} onBlur={e => set(key, parsePorts(e.target.value))} />
      </div>
    )
  }

  const list = (key: string) => {
    const current = Array.isArray(config[key]) ? (config[key] as string[]).join(', ') : ''
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id + key}>{t(`serviceCore.${key}`)}</Label>
        <Input key={current} id={id + key} dir="ltr" defaultValue={current} onBlur={e => set(key, e.target.value.split(/[\s,،]+/).filter(Boolean))} />
      </div>
    )
  }
  const area = (key: string) => (
    <div className="space-y-1.5 sm:col-span-2">
      <Label htmlFor={id + key}>{t(`serviceCore.${key}`)}</Label>
      <Textarea id={id + key} dir="ltr" rows={3} value={String(config[key] ?? '')} onChange={e => set(key, e.target.value)} />
    </div>
  )
  const toggle = (key: string) => (
    <div className="flex items-center justify-between gap-3 sm:col-span-2">
      <Label htmlFor={id + key}>{t(`serviceCore.${key}`)}</Label>
      <Switch id={id + key} checked={config[key] === true} onCheckedChange={checked => set(key, checked)} />
    </div>
  )

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {text('tag')}
      {ports('ports')}
      {text('listen', { placeholder: '0.0.0.0' })}
      {type === 'ocserv' || type === 'openvpn' || type === 'ipsec' ? (
        <>
          {text('server_name')}
          {text('ipv4_network')}
          {list('dns')}
          {type === 'openvpn' && text('proto', { placeholder: 'udp / tcp' })}
          {type === 'ocserv' && (
            <>
              {number('max_clients')}
              {number('max_sessions_per_user')}
              {toggle('disable_udp')}
            </>
          )}
          {text('binary')}
          <p className="text-muted-foreground text-xs sm:col-span-2">{t('serviceCore.certHint')}</p>
          {area('ca_cert')}
          {area('server_cert')}
          {area('server_key')}
        </>
      ) : type === 'mtproto' ? (
        <>
          {text('domain')}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor={id + 'secret'}>{t('serviceCore.secret')}</Label>
            <div className="flex gap-2" dir="ltr">
              <Input id={id + 'secret'} value={String(config.secret ?? '')} onChange={e => set('secret', e.target.value)} />
              <Button type="button" size="icon" variant="outline" aria-label={t('serviceCore.generateSecret')} onClick={() => set('secret', generateMTProtoSecret())}>
                <RefreshCcw className="h-4 w-4" />
              </Button>
            </div>
          </div>
          {text('binary', { placeholder: 'mtg' })}
        </>
      ) : (
        <>
          {ports('blocked_ports')}
          {number('max_sessions_per_user')}
          {number('idle_timeout_seconds')}
          {number('dial_timeout_seconds')}
          {area('host_key')}
          {area('banner')}
          {toggle('allow_private_networks')}
        </>
      )}
    </div>
  )
}
