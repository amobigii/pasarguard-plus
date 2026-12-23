import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { fetcher } from '@/service/http'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorMessage } from './error-message'

export default function BackupCard() {
  const { t } = useTranslation()
  const [file, setFile] = useState<File | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  const download = async () => {
    setBusy(true)
    try {
      const blob = await fetcher<Blob>('/api/backup', { responseType: 'blob' as 'json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `pasarguard-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.pgbak`
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const restore = async () => {
    if (!file) return
    setBusy(true)
    try {
      await fetcher('/api/backup/restore', { method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' } })
      toast.success(t('backup.restored'), { duration: Infinity })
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
        <CardTitle>{t('backup.title')}</CardTitle>
        <CardDescription>{t('backup.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button type="button" onClick={download} disabled={busy}>
          {t('backup.download')}
        </Button>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            type="file"
            accept=".pgbak"
            aria-label={t('backup.restore')}
            disabled={busy}
            onChange={e => {
              setFile(e.target.files?.[0] ?? null)
              setConfirming(false)
            }}
          />
          <Button type="button" variant="destructive" disabled={!file || busy} onClick={confirming ? restore : () => setConfirming(true)}>
            {t(confirming ? 'backup.confirm' : 'backup.restore')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
