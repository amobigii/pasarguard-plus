import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { fetcher } from '@/service/http'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

interface UpdateStatus {
  alive: boolean
  status: '' | 'queued' | 'running' | 'success' | 'failed'
  log: string
}

/** Result and log of the last update started from the dashboard. */
export default function UpdateCard() {
  const { t } = useTranslation()
  const { data } = useQuery({
    queryKey: ['/api/update'],
    queryFn: () => fetcher<UpdateStatus>('/api/update'),
    refetchInterval: query => (['queued', 'running'].includes(query.state.data?.status ?? '') ? 3000 : false),
  })
  if (!data) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('panelUpdate.title')}</CardTitle>
        <CardDescription>{t(data.alive ? 'panelUpdate.hint' : 'panelUpdate.stuck')}</CardDescription>
        {data.status && <p className="text-sm font-medium">{t(`panelUpdate.status.${data.status}`)}</p>}
        {data.log && (
          <pre dir="ltr" className="bg-muted max-h-48 overflow-auto rounded-md p-2 text-xs whitespace-pre-wrap">
            {data.log}
          </pre>
        )}
      </CardHeader>
    </Card>
  )
}
