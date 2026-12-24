import useDirDetection from '@/hooks/use-dir-detection'
import { cn } from '@/lib/utils'
import { type SystemUsersStats, useGetSystemUsersStats } from '@/service/api'
import { UserCheck, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Surface } from '@/components/ds/surface'
import { CardTitle } from '@/components/ui/card'
import { CountUp } from '@/components/ui/count-up'

const UsersStatistics = () => {
  const { t } = useTranslation()
  const dir = useDirDetection()
  const [prevData, setPrevData] = useState<SystemUsersStats | null>(null)
  const [isIncreased, setIsIncreased] = useState<Record<string, boolean>>({})

  const { data } = useGetSystemUsersStats(undefined, {
    query: {
      refetchInterval: 5000,
    },
  })

  useEffect(() => {
    if (prevData && data) {
      setIsIncreased({
        online_users: data.online_users > prevData.online_users,
        active_users: data.active_users > prevData.active_users,
        total_user: data.total_user > prevData.total_user,
      })
    }
    setPrevData(data ?? null)
  }, [data])

  return (
    <div className={cn('grid w-full gap-3 sm:gap-4', 'grid-cols-3', 'auto-rows-fr', dir === 'rtl' && 'lg:grid-flow-col-reverse')}>
      {/* Online Users */}
      <div className="w-full">
        <Surface dir={dir} delay={0.04} className="group relative w-full px-2 py-3 sm:px-5 sm:py-6">
          <CardTitle className="flex min-w-0 flex-col items-center justify-between gap-1 overflow-hidden text-center sm:flex-row sm:gap-x-4 sm:text-start">
            <div className="flex min-w-0 flex-1 items-center gap-x-1.5 overflow-hidden text-xs sm:min-h-8 sm:gap-x-4 sm:text-base">
              <div className="min-h-[10px] min-w-[10px] shrink-0 rounded-full bg-green-500 shadow-sm status-live" />
              <span>{t('statistics.onlineUsers')}</span>
            </div>
            <span className={cn('shrink-0 text-2xl sm:mx-2 sm:text-3xl tabular-nums transition-all duration-500', isIncreased.online_users ? 'animate-zoom-out' : '')}>
              {data ? <CountUp end={data.online_users} /> : 0}
            </span>
          </CardTitle>
        </Surface>
      </div>

      {/* Active Users */}
      <div className="w-full">
        <Surface dir={dir} delay={0.08} className="group relative w-full px-2 py-3 sm:px-5 sm:py-6">
          <CardTitle className="flex min-w-0 flex-col items-center justify-between gap-1 overflow-hidden text-center sm:flex-row sm:gap-x-4 sm:text-start">
            <div className="flex min-w-0 flex-1 items-center gap-x-1.5 overflow-hidden text-xs sm:min-h-8 sm:gap-x-4 sm:text-base">
              <UserCheck className="h-5 w-5 shrink-0" />
              <span>{t('statistics.activeUsers')}</span>
            </div>
            <span className={cn('shrink-0 text-2xl sm:mx-2 sm:text-3xl tabular-nums transition-all duration-500', isIncreased.active_users ? 'animate-zoom-out' : '')}>
              {data ? <CountUp end={data.active_users} /> : 0}
            </span>
          </CardTitle>
        </Surface>
      </div>

      {/* Total Users */}
      <div className="w-full">
        <Surface dir={dir} delay={0.12} className="group relative w-full px-2 py-3 sm:px-5 sm:py-6">
          <CardTitle className="flex min-w-0 flex-col items-center justify-between gap-1 overflow-hidden text-center sm:flex-row sm:gap-x-4 sm:text-start">
            <div className="flex min-w-0 flex-1 items-center gap-x-1.5 overflow-hidden text-xs sm:min-h-8 sm:gap-x-4 sm:text-base">
              <Users className="h-5 w-5 shrink-0" />
              <span>{t('statistics.users')}</span>
            </div>
            <span className={cn('shrink-0 text-2xl sm:mx-2 sm:text-3xl tabular-nums transition-all duration-500', isIncreased.total_user ? 'animate-zoom-out' : '')}>
              {data ? <CountUp end={data.total_user} /> : 0}
            </span>
          </CardTitle>
        </Surface>
      </div>
    </div>
  )
}

export default UsersStatistics
