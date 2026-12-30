import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useAdmin } from '@/hooks/use-admin'
import { useSystemVersion } from '@/hooks/use-system-version'
import { useVersionCheck } from '@/hooks/use-version-check'
import { fetcher } from '@/service/http'
import { isOwner } from '@/utils/rbac'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleFadingArrowUp, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorMessage } from './error-message'

interface UpdateStatus {
  enabled: boolean
  alive?: boolean
  status: '' | 'queued' | 'running' | 'success' | 'failed'
}

/** Tells the owner a newer release exists and installs it after confirmation. */
export function PanelUpdateBanner() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { admin } = useAdmin()
  const owner = isOwner(admin)
  const { currentVersion } = useSystemVersion({ enabled: owner })
  const { hasUpdate, latestVersion, releaseUrl } = useVersionCheck(currentVersion, { enabled: owner })
  const [confirming, setConfirming] = useState(false)
  const [started, setStarted] = useState(false)
  const { data } = useQuery({
    queryKey: ['/api/update'],
    queryFn: () => fetcher<UpdateStatus>('/api/update'),
    enabled: owner && hasUpdate,
    // the panel restarts during the update: keep asking through the errors
    refetchInterval: started ? 4000 : false,
  })
  const busy = started || data?.status === 'queued' || data?.status === 'running'
  const [stuck, setStuck] = useState(false)

  // the server picks a request up within seconds; a long "queued" means nothing is watching for it
  useEffect(() => {
    setStuck(false)
    if (data?.status !== 'queued') return
    const timer = window.setTimeout(() => setStuck(true), 45_000)
    return () => window.clearTimeout(timer)
  }, [data?.status])

  useEffect(() => {
    if (!started) return
    if (data?.status === 'success') window.location.reload()
    if (data?.status === 'failed') {
      setStarted(false)
      toast.error(t('panelUpdate.status.failed'))
    }
  }, [started, data?.status, t])

  if (!owner || !hasUpdate) return null

  const update = async () => {
    setConfirming(false)
    try {
      await fetcher('/api/update/latest', { method: 'POST' })
      // forget the previous result before following this one
      queryClient.setQueryData<UpdateStatus>(['/api/update'], { enabled: true, status: 'queued' })
      setStarted(true)
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  return (
    <div className="w-full px-4 pt-3">
      <Card className="border-primary/40">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            {busy ? <Loader2 className="text-primary h-5 w-5 shrink-0 animate-spin" /> : <CircleFadingArrowUp className="text-primary h-5 w-5 shrink-0" />}
            <div className="min-w-0 text-sm">
              <p className="font-medium">
                {t('panelUpdate.available')} <span dir="ltr">v{latestVersion}</span>
              </p>
              <p className="text-muted-foreground text-xs">
                {stuck || data?.alive === false ? t('panelUpdate.stuck') : busy ? t('panelUpdate.status.running') : data && !data.enabled ? t('panelUpdate.disabled') : confirming ? t('panelUpdate.confirm') : t('panelUpdate.hint')}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            {releaseUrl && (
              <Button type="button" variant="outline" size="sm" asChild>
                <a href={releaseUrl} target="_blank" rel="noreferrer">
                  {t('panelUpdate.changes')}
                </a>
              </Button>
            )}
            {data?.enabled && data.alive !== false && !busy && (
              <Button type="button" size="sm" onClick={confirming ? update : () => setConfirming(true)}>
                {t(confirming ? 'panelUpdate.yes' : 'panelUpdate.start')}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
