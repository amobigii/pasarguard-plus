import { Gauge } from '@/components/ds/gauge'
import { Surface } from '@/components/ds/surface'
import { AnimatedNumber } from '@/components/motion/animated-number'
import { Skeleton } from '@/components/ui/skeleton'
import useDirDetection from '@/hooks/use-dir-detection'
import { SPRING_SOFT } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { SystemResourceStats, SystemUsersStats } from '@/service/api'
import { formatBytes } from '@/utils/formatByte'
import { formatDuration } from '@/utils/formatDuration'
import { motion } from 'motion/react'
import { Clock3, Cpu, Database, Download, HardDrive, MemoryStick, Upload, Users, Wifi } from 'lucide-react'
import { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

const num = (v: unknown) => Number(v) || 0
const clamp = (v: number) => Math.min(100, Math.max(0, v))

function TileTitle({ icon: Icon, children, live }: { icon: typeof Cpu; children: ReactNode; live?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <div className="bg-primary/15 text-primary grid size-9 place-items-center rounded-xl">
        <Icon className="size-[18px]" />
      </div>
      <p className="text-muted-foreground text-sm font-medium">{children}</p>
      {live && <span className="status-live ms-auto size-2 rounded-full bg-green-500" />}
    </div>
  )
}

function Bar({ segments }: { segments: { key: string; value: number; className: string }[] }) {
  const total = segments.reduce((a, s) => a + s.value, 0)
  return (
    <div className="flex h-3 w-full gap-1 overflow-hidden rounded-full bg-[hsl(var(--glass-border-soft))] p-[2px]">
      {segments.map(s => (
        <motion.div key={s.key} className={cn('h-full rounded-full', s.className)} initial={{ width: 0 }} animate={{ width: total > 0 ? `${(s.value / total) * 100}%` : 0 }} transition={{ ...SPRING_SOFT, stiffness: 90, damping: 20 }} />
      ))}
    </div>
  )
}

const DashboardStatistics = ({ resourceData, usersData }: { resourceData: SystemResourceStats | undefined; usersData: SystemUsersStats | undefined }) => {
  const { t } = useTranslation()
  const dir = useDirDetection()
  const grid = 'grid w-full grid-cols-1 gap-4 md:grid-cols-6 lg:grid-cols-12 lg:gap-5'

  if (!resourceData && !usersData) {
    return (
      <div className={grid} dir={dir}>
        {[0, 1, 2, 3, 4, 5].map(i => (
          <Surface key={i} delay={i * 0.05} className={cn('p-6', i === 0 ? 'md:col-span-6 lg:col-span-8' : i === 1 ? 'md:col-span-6 lg:col-span-4' : i < 5 ? 'md:col-span-2 lg:col-span-4' : 'md:col-span-6 lg:col-span-12')}>
            <Skeleton className="mb-6 h-9 w-40 rounded-xl" />
            <Skeleton className="h-14 w-56 rounded-xl" />
            <Skeleton className="mt-6 h-3 w-full rounded-full" />
          </Surface>
        ))}
      </div>
    )
  }

  const memUsed = num(resourceData?.mem_used)
  const memTotal = num(resourceData?.mem_total)
  const diskUsed = num(resourceData?.disk_used)
  const diskTotal = num(resourceData?.disk_total)
  const memPct = memTotal > 0 ? clamp((memUsed / memTotal) * 100) : 0
  const diskPct = diskTotal > 0 ? clamp((diskUsed / diskTotal) * 100) : 0
  const cpu = Math.round(clamp(num(resourceData?.cpu_usage)) * 10) / 10
  const cores = num(resourceData?.cpu_cores)
  const uptime = resourceData ? formatDuration(resourceData.uptime_seconds, t) : null

  const incoming = num(usersData?.incoming_bandwidth)
  const outgoing = num(usersData?.outgoing_bandwidth)
  const traffic = incoming + outgoing

  const total = num(usersData?.total_user)
  const online = num(usersData?.online_users)
  const active = num(usersData?.active_users)
  const segments = [
    { key: 'active', label: t('statistics.activeUsers'), value: active, className: 'bg-gradient-to-r from-emerald-400 to-emerald-500', dot: 'bg-emerald-400' },
    { key: 'hold', label: t('status.on_hold', { defaultValue: 'On hold' }), value: num(usersData?.on_hold_users), className: 'bg-gradient-to-r from-violet-400 to-violet-500', dot: 'bg-violet-400' },
    { key: 'limited', label: t('status.limited', { defaultValue: 'Limited' }), value: num(usersData?.limited_users), className: 'bg-gradient-to-r from-rose-400 to-rose-500', dot: 'bg-rose-400' },
    { key: 'expired', label: t('status.expired', { defaultValue: 'Expired' }), value: num(usersData?.expired_users), className: 'bg-gradient-to-r from-amber-400 to-amber-500', dot: 'bg-amber-400' },
    { key: 'disabled', label: t('status.disabled', { defaultValue: 'Disabled' }), value: num(usersData?.disabled_users), className: 'bg-gradient-to-r from-slate-400 to-slate-500', dot: 'bg-slate-400' },
  ]

  const bytes = (v: number) => formatBytes(v, 1)
  const gb = (v: number) => formatBytes(v, 1, false, false, 'GB')

  return (
    <div className={grid} dir={dir}>
      {/* Traffic hero */}
      <Surface tilt delay={0.04} className="flex flex-col justify-between gap-8 p-6 sm:p-8 md:col-span-6 lg:col-span-8">
        <TileTitle icon={Database}>{t('statistics.totalTraffic')}</TileTitle>
        <div>
          <p dir="ltr" className="text-5xl font-semibold tracking-tight sm:text-7xl">
            <AnimatedNumber value={traffic} format={bytes} duration={1.4} />
          </p>
          <div className="mt-6">
            <Bar
              segments={[
                { key: 'in', value: incoming, className: 'bg-gradient-to-r from-emerald-400 to-teal-400' },
                { key: 'out', value: outgoing, className: 'bg-gradient-to-r from-sky-400 to-indigo-400' },
              ]}
            />
            <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
              <span className="flex items-center gap-2 text-emerald-500 dark:text-emerald-400">
                <Download className="size-4" />
                <AnimatedNumber value={incoming} format={bytes} className="font-medium" />
              </span>
              <span className="flex items-center gap-2 text-sky-500 dark:text-sky-400">
                <Upload className="size-4" />
                <AnimatedNumber value={outgoing} format={bytes} className="font-medium" />
              </span>
            </div>
          </div>
        </div>
      </Surface>

      {/* Uptime */}
      <Surface delay={0.1} className="flex flex-col justify-between gap-8 p-6 sm:p-8 md:col-span-6 lg:col-span-4">
        <TileTitle icon={Clock3} live>
          {t('statistics.uptime')}
        </TileTitle>
        <div>
          <p className="text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">{uptime}</p>
          {cores > 0 && (
            <p className="text-muted-foreground mt-4 flex items-center gap-2 text-sm">
              <Cpu className="size-4" />
              <span dir="ltr">{cores}</span> {t('statistics.cores')}
            </p>
          )}
        </div>
      </Surface>

      {/* Gauges */}
      {[
        { key: 'cpu', icon: Cpu, title: t('statistics.cpuUsage'), value: cpu, detail: cores > 0 ? `${cores} ${t('statistics.cores')}` : null },
        { key: 'ram', icon: MemoryStick, title: t('statistics.ramUsage'), value: memPct, detail: null, used: memUsed, tot: memTotal },
        { key: 'disk', icon: HardDrive, title: t('statistics.diskUsage'), value: diskPct, detail: null, used: diskUsed, tot: diskTotal },
      ].map((g, i) => (
        <Surface key={g.key} tilt delay={0.16 + i * 0.06} className="flex flex-col items-center gap-5 p-6 md:col-span-2 lg:col-span-4">
          <div className="w-full">
            <TileTitle icon={g.icon}>{g.title}</TileTitle>
          </div>
          <Gauge value={g.value} size={156} />
          <p dir="ltr" className="text-muted-foreground min-h-5 text-sm">
            {g.tot !== undefined ? (
              <>
                <AnimatedNumber value={g.used ?? 0} format={gb} className="text-foreground font-medium" /> / {gb(g.tot)} GB
              </>
            ) : (
              g.detail
            )}
          </p>
        </Surface>
      ))}

      {/* Users */}
      <Surface delay={0.34} className="flex flex-col gap-7 p-6 sm:p-8 md:col-span-6 lg:col-span-12">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <TileTitle icon={Users}>{t('statistics.users')}</TileTitle>
            <p dir="ltr" className="mt-5 text-5xl font-semibold tracking-tight sm:text-6xl">
              <AnimatedNumber value={total} />
            </p>
          </div>
          <div className="flex gap-8 text-sm">
            <div>
              <p className="text-muted-foreground mb-1 flex items-center gap-2">
                <Wifi className="size-4 text-emerald-500" />
                {t('statistics.onlineUsers')}
              </p>
              <p dir="ltr" className="text-3xl font-semibold">
                <AnimatedNumber value={online} />
              </p>
            </div>
            <div>
              <p className="text-muted-foreground mb-1">{t('statistics.activeUsers')}</p>
              <p dir="ltr" className="text-3xl font-semibold">
                <AnimatedNumber value={active} />
              </p>
            </div>
          </div>
        </div>
        <div>
          <Bar segments={segments} />
          <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
            {segments.map(s => (
              <div key={s.key} className="flex items-center gap-2">
                <span className={cn('size-2.5 rounded-full', s.dot)} />
                <span className="text-muted-foreground truncate">{s.label}</span>
                <AnimatedNumber value={s.value} className="ms-auto font-medium" />
              </div>
            ))}
          </div>
        </div>
      </Surface>
    </div>
  )
}

export default DashboardStatistics
