import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { fetcher } from '@/service/http'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorMessage } from './error-message'

interface UpdateStatus {
  enabled: boolean
  upload_allowed: boolean
  status: '' | 'queued' | 'running' | 'success' | 'failed'
  log: string
}

const KEY = ['/api/update']

export default function UpdateCard() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  // The panel restarts during an update, so keep polling through errors
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: () => fetcher<UpdateStatus>(KEY[0]),
    refetchInterval: query => (['queued', 'running'].includes(query.state.data?.status ?? '') ? 3000 : false),
  })
  const [file, setFile] = useState<File | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!data) return null
  const active = busy || data.status === 'queued' || data.status === 'running'

  const upload = async () => {
    if (!file) return
    setBusy(true)
    try {
      await fetcher(KEY[0], { method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' } })
      await queryClient.invalidateQueries({ queryKey: KEY })
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('panelUpdate.title')}</CardTitle>
        <CardDescription>{t(data.upload_allowed ? 'panelUpdate.description' : 'panelUpdate.uploadDisabled')}</CardDescription>
      </CardHeader>
      {data.upload_allowed && (
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              type="file"
              accept=".zip"
              aria-label={t('panelUpdate.title')}
              disabled={active}
              onChange={e => {
                setFile(e.target.files?.[0] ?? null)
                setConfirming(false)
              }}
            />
            <Button type="button" disabled={!file || active} onClick={confirming ? upload : () => setConfirming(true)}>
              {t(confirming ? 'panelUpdate.confirm' : 'panelUpdate.start')}
            </Button>
          </div>
          {data.status && <p className="text-sm font-medium">{t(`panelUpdate.status.${data.status}`)}</p>}
          {data.log && (
            <pre dir="ltr" className="bg-muted max-h-48 overflow-auto rounded-md p-2 text-xs whitespace-pre-wrap">
              {data.log}
            </pre>
          )}
        </CardContent>
      )}
    </Card>
  )
}
