import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { fetcher } from '@/service/http'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorMessage } from './error-message'

interface State {
  enabled: boolean
  chat_id: string
  interval_hours: number
  last_sent: string | null
  last_error: string
}

const KEY = ['/api/backup/telegram']

export default function TelegramBackupCard() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { data } = useQuery({ queryKey: KEY, queryFn: () => fetcher<State>(KEY[0]) })
  const [edited, setEdited] = useState<Partial<State>>({})
  const [busy, setBusy] = useState(false)
  if (!data) return null
  const values = { ...data, ...edited }

  const run = async (send: boolean) => {
    setBusy(true)
    try {
      await fetcher(KEY[0], { method: 'PUT', body: { enabled: values.enabled, chat_id: values.chat_id.trim(), interval_hours: Number(values.interval_hours) } })
      if (send) await fetcher(`${KEY[0]}/send`, { method: 'POST' })
      toast.success(t(send ? 'telegramBackup.sent' : 'telegramBackup.saved'))
      setEdited({})
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      await queryClient.invalidateQueries({ queryKey: KEY })
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('telegramBackup.title')}</CardTitle>
        <CardDescription>{t('telegramBackup.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="tg-backup-enabled">{t('telegramBackup.enabled')}</Label>
          <Switch id="tg-backup-enabled" checked={values.enabled} onCheckedChange={enabled => setEdited({ ...edited, enabled })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="tg-backup-chat">{t('telegramBackup.chatId')}</Label>
            <Input id="tg-backup-chat" dir="ltr" value={values.chat_id} onChange={e => setEdited({ ...edited, chat_id: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tg-backup-hours">{t('telegramBackup.hours')}</Label>
            <Input id="tg-backup-hours" dir="ltr" type="number" min={1} max={720} value={values.interval_hours} onChange={e => setEdited({ ...edited, interval_hours: Number(e.target.value) })} />
          </div>
        </div>
        {data.last_sent && (
          <p className="text-muted-foreground text-xs">
            {t('telegramBackup.lastAttempt')}: {new Date(data.last_sent).toLocaleString()}
          </p>
        )}
        {data.last_error && <p className="text-destructive text-sm break-words">{data.last_error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy} onClick={() => run(false)}>
            {t('telegramBackup.save')}
          </Button>
          <Button type="button" variant="outline" disabled={busy || !values.chat_id} onClick={() => run(true)}>
            {t('telegramBackup.sendNow')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
