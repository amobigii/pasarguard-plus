import { fetcher } from '@/service/http'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

interface Sample {
  time: string
  up: boolean
  loss: number
  latency_ms: number | null
  rx_bytes_per_second: number
  tx_bytes_per_second: number
}

const rate = (bytes: number) => {
  const bits = bytes * 8
  if (bits >= 1e6) return `${(bits / 1e6).toFixed(1)} Mbit/s`
  if (bits >= 1e3) return `${(bits / 1e3).toFixed(0)} kbit/s`
  return `${bits.toFixed(0)} bit/s`
}

/** Latest latency, loss and throughput, with one bar per minute (red = down, height = latency). */
export function TunnelMonitor({ tunnelId }: { tunnelId: number }) {
  const { t } = useTranslation()
  const { data } = useQuery({
    queryKey: ['/api/tunnels', tunnelId, 'history'],
    queryFn: () => fetcher<Sample[]>(`/api/tunnels/${tunnelId}/history`),
    refetchInterval: 30_000,
  })
  const last = data?.[data.length - 1]
  if (!data || !last) return <p className="text-muted-foreground text-xs">{t('tunnels.waiting')}</p>
  const highest = Math.max(1, ...data.map(sample => sample.latency_ms ?? 0))

  const item = (label: string, value: string) => (
    <div className="bg-muted rounded-lg px-2 py-1.5">
      <div className="text-muted-foreground text-[11px]">{label}</div>
      <div className="truncate text-sm font-medium" dir="ltr">
        {value}
      </div>
    </div>
  )

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {item(t('tunnels.ping'), last.latency_ms === null ? '—' : `${last.latency_ms.toFixed(0)} ms`)}
        {item(t('tunnels.loss'), `${last.loss.toFixed(0)}%`)}
        {item(t('tunnels.download'), rate(last.rx_bytes_per_second))}
        {item(t('tunnels.upload'), rate(last.tx_bytes_per_second))}
      </div>
      <div className="flex h-10 items-end gap-px" dir="ltr" role="img" aria-label={t('tunnels.history')}>
        {data.slice(-60).map(sample => (
          <div
            key={sample.time}
            title={`${new Date(sample.time).toLocaleTimeString()} · ${sample.latency_ms?.toFixed(0) ?? '—'} ms · ${sample.loss}%`}
            className={`min-w-0 flex-1 rounded-sm ${sample.up ? (sample.loss > 0 ? 'bg-amber-500' : 'bg-emerald-500') : 'bg-destructive'}`}
            style={{ height: sample.up ? `${Math.max(12, ((sample.latency_ms ?? 0) / highest) * 100)}%` : '100%' }}
          />
        ))}
      </div>
    </div>
  )
}
