import { errorMessage } from '@/features/maintenance/error-message'
import { fetcher } from '@/service/http'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

export interface Server {
  id: number
  name: string
  address: string
  address_v6: string
  ssh_port: number
  ssh_username: string
  role_vpn: boolean
  role_tunnel: boolean
  nodes: { node_id: number; name: string; port: number }[]
}

export interface Job {
  id: string
  status: 'running' | 'success' | 'failed'
  log: string[]
}

export const useServers = () => useQuery({ queryKey: ['/api/servers'], queryFn: () => fetcher<Server[]>('/api/servers') })

/** Follows one background job and calls `onDone` when it succeeds. */
export function useJob(onDone: (job: Job) => void) {
  const [job, setJob] = useState<Job | null>(null)
  const [busy, setBusy] = useState(false)
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    if (job?.status !== 'running') return
    const timer = window.setTimeout(async () => {
      try {
        const next = await fetcher<Job>(`/api/server-jobs/${job.id}`)
        setJob(next)
        if (next.status === 'success') done.current(next)
      } catch {
        setJob({ ...job }) // try again
      }
    }, 2000)
    return () => window.clearTimeout(timer)
  }, [job])

  const start = async (url: string, body: unknown) => {
    setBusy(true)
    setJob(null)
    try {
      setJob(await fetcher<Job>(url, { method: 'POST', body: body as Record<string, unknown> }))
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    } finally {
      setBusy(false)
    }
  }

  const reset = () => setJob(null)
  return { job, start, reset, running: busy || job?.status === 'running' }
}

export function JobLog({ job }: { job: Job | null }) {
  const { t } = useTranslation()
  if (!job) return null
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{t(`servers.job.${job.status}`)}</p>
      <pre dir="ltr" className="bg-muted max-h-48 overflow-auto rounded-md p-2 text-xs whitespace-pre-wrap">
        {job.log.slice(-60).join('\n')}
      </pre>
    </div>
  )
}
