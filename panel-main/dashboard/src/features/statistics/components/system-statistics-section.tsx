import { Gauge } from '@/components/ds/gauge'
import { Surface } from '@/components/ds/surface'
import { AnimatedNumber } from '@/components/motion/animated-number'
import { SPRING_SOFT } from '@/lib/motion'
import { motion } from 'motion/react'
import { SystemResourceStats, SystemUsersStats, NodeRealtimeStats } from '@/service/api'
import { useTranslation } from 'react-i18next'
import { Clock3, Cpu, MemoryStick, HardDrive, Database, Upload, Download } from 'lucide-react'
import { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import useDirDetection from '@/hooks/use-dir-detection'
import { formatBytes } from '@/utils/formatByte'
import { formatDuration } from '@/utils/formatDuration'

interface SystemStatisticsSectionProps {
  currentStats?: SystemResourceStats | NodeRealtimeStats | null
  usersStats?: SystemUsersStats
}

export default function SystemStatisticsSection({ currentStats, usersStats }: SystemStatisticsSectionProps) {
  const { t } = useTranslation()
  const dir = useDirDetection()

  const formatMbpsPair = (bytesPerSecond: number, decimals = 1) => {
    const mbps = (bytesPerSecond * 8) / (1024 * 1024)
    const mbpsText = mbps.toFixed(decimals).replace(/\.0$/, '')
    const mbPerSec = bytesPerSecond / (1024 * 1024)
    const mbPerSecText = mbPerSec.toFixed(decimals).replace(/\.0$/, '')

    return { mbpsText, mbPerSecText }
  }

  // Helper to check if stats are from a node (realtime stats)
  const isNodeStats = (stats: SystemResourceStats | NodeRealtimeStats): stats is NodeRealtimeStats => {
    return 'incoming_bandwidth_speed' in stats
  }

  const getTotalTrafficValue = () => {
    if (!currentStats) return 0

    if (isNodeStats(currentStats)) {
      // Node stats - use bandwidth speed
      return Number(currentStats.incoming_bandwidth_speed) + Number(currentStats.outgoing_bandwidth_speed)
    } else {
      // Master server stats - use total traffic
      return Number(usersStats?.incoming_bandwidth) + Number(usersStats?.outgoing_bandwidth)
    }
  }

  const getIncomingBandwidth = () => {
    if (!currentStats) return 0

    if (isNodeStats(currentStats)) {
      return Number(currentStats.incoming_bandwidth_speed) || 0
    } else {
      return Number(usersStats?.incoming_bandwidth) || 0
    }
  }

  const getOutgoingBandwidth = () => {
    if (!currentStats) return 0

    if (isNodeStats(currentStats)) {
      return Number(currentStats.outgoing_bandwidth_speed) || 0
    } else {
      return Number(usersStats?.outgoing_bandwidth) || 0
    }
  }

  const getMemoryUsage = () => {
    if (!currentStats) return { used: 0, total: 0, percentage: 0 }

    const memUsed = Number(currentStats.mem_used) || 0
    const memTotal = Number(currentStats.mem_total) || 0
    const percentage = memTotal > 0 ? (memUsed / memTotal) * 100 : 0

    return { used: memUsed, total: memTotal, percentage }
  }

  const getDiskUsage = () => {
    if (!currentStats || isNodeStats(currentStats)) return { used: 0, total: 0, percentage: 0 }

    const diskUsed = Number(currentStats.disk_used) || 0
    const diskTotal = Number(currentStats.disk_total) || 0
    const percentage = diskTotal > 0 ? (diskUsed / diskTotal) * 100 : 0

    return { used: diskUsed, total: diskTotal, percentage }
  }

  const getCpuInfo = () => {
    if (!currentStats) return { usage: 0, cores: 0 }

    let cpuUsage = Number(currentStats.cpu_usage) || 0
    const cpuCores = Number(currentStats.cpu_cores) || 0

    // CPU usage is already in percentage (0-100), no need to multiply
    // Just ensure it's within reasonable bounds
    cpuUsage = Math.min(Math.max(cpuUsage, 0), 100)

    return { usage: Math.round(cpuUsage * 10) / 10, cores: cpuCores } // Round to 1 decimal place
  }

  const getUptimeSeconds = () => {
    if (!currentStats) return null

    return isNodeStats(currentStats) ? currentStats.uptime : currentStats.uptime_seconds
  }

  const memory = getMemoryUsage()
  const disk = getDiskUsage()
  const cpu = getCpuInfo()
  const memoryPercent = Math.min(Math.max(memory.percentage, 0), 100)
  const diskPercent = Math.min(Math.max(disk.percentage, 0), 100)
  const nodeStatsMode = !!currentStats && isNodeStats(currentStats)
  const hasTrafficStats = nodeStatsMode || !!usersStats
  const incomingSpeed = formatMbpsPair(getIncomingBandwidth() || 0)
  const outgoingSpeed = formatMbpsPair(getOutgoingBandwidth() || 0)
  const uptimeSeconds = getUptimeSeconds()
  const uptime = uptimeSeconds !== null ? formatDuration(uptimeSeconds, t) : null

  const mb = (bytesPerSecond: number) => bytesPerSecond / (1024 * 1024)
  const fmt1 = (v: number) => String(Math.round(v * 10) / 10)
  const gb = (v: number) => formatBytes(v, 1, false, false, 'GB')
  const bytes = (v: number) => formatBytes(v, 1)
  const incoming = getIncomingBandwidth() || 0
  const outgoing = getOutgoingBandwidth() || 0
  const total = getTotalTrafficValue() || 0

  const Title = ({ icon: Icon, children }: { icon: typeof Cpu; children: ReactNode }) => (
    <div className="flex items-center gap-3">
      <div className="bg-primary/15 text-primary grid size-9 place-items-center rounded-xl">
        <Icon className="size-[18px]" />
      </div>
      <p className="text-muted-foreground text-sm font-medium">{children}</p>
    </div>
  )

  const Speed = ({ icon, title, speed, value, delay }: { icon: typeof Cpu; title: string; speed: { mbpsText: string }; value: number; delay: number }) => (
    <Surface tilt delay={delay} className="flex flex-col justify-between gap-8 p-6 md:col-span-2 lg:col-span-4">
      <Title icon={icon}>{title}</Title>
      <div dir="ltr">
        <p className="text-4xl font-semibold tracking-tight sm:text-5xl">
          <AnimatedNumber value={mb(value)} format={fmt1} /> <span className="text-muted-foreground text-lg font-normal">MB/s</span>
        </p>
        <span className="bg-foreground/5 text-muted-foreground mt-3 inline-block rounded-full px-3 py-1 text-xs font-medium">{speed.mbpsText} Mb/s</span>
      </div>
    </Surface>
  )

  const share = total > 0 ? [incoming / total, outgoing / total] : [0, 0]

  return (
    <div dir={dir} className="grid w-full grid-cols-1 gap-4 md:grid-cols-6 lg:grid-cols-12 lg:gap-5">
      {nodeStatsMode ? (
        <>
          <Speed icon={Upload} title={t('statistics.uplink')} speed={outgoingSpeed} value={outgoing} delay={0.04} />
          <Speed icon={Download} title={t('statistics.downlink')} speed={incomingSpeed} value={incoming} delay={0.1} />
        </>
      ) : (
        hasTrafficStats && (
          <Surface tilt delay={0.04} className="flex flex-col justify-between gap-8 p-6 sm:p-8 md:col-span-6 lg:col-span-8">
            <Title icon={Database}>{t('statistics.totalTraffic')}</Title>
            <div>
              <p dir="ltr" className="text-5xl font-semibold tracking-tight sm:text-7xl">
                <AnimatedNumber value={total} format={bytes} duration={1.4} />
              </p>
              <div className="mt-6 flex h-3 w-full gap-1 overflow-hidden rounded-full bg-[hsl(var(--glass-border-soft))] p-[2px]">
                <motion.div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-400" initial={{ width: 0 }} animate={{ width: `${share[0] * 100}%` }} transition={{ ...SPRING_SOFT, stiffness: 90, damping: 20 }} />
                <motion.div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-indigo-400" initial={{ width: 0 }} animate={{ width: `${share[1] * 100}%` }} transition={{ ...SPRING_SOFT, stiffness: 90, damping: 20 }} />
              </div>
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
          </Surface>
        )
      )}

      {uptime && (
        <Surface delay={0.16} className={cn('flex flex-col justify-between gap-8 p-6 sm:p-8 md:col-span-6', nodeStatsMode ? 'lg:col-span-4' : 'lg:col-span-4')}>
          <Title icon={Clock3}>{t('statistics.uptime')}</Title>
          <p className="text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">{uptime}</p>
        </Surface>
      )}

      {[
        { key: 'cpu', icon: Cpu, title: t('statistics.cpuUsage'), value: cpu.usage, sub: cpu.cores > 0 ? `${cpu.cores} ${t('statistics.cores')}` : null, used: undefined as number | undefined, tot: 0, show: true },
        { key: 'ram', icon: MemoryStick, title: t('statistics.ramUsage'), value: memoryPercent, sub: null, used: memory.used, tot: memory.total, show: true },
        { key: 'disk', icon: HardDrive, title: t('statistics.diskUsage'), value: diskPercent, sub: null, used: disk.used, tot: disk.total, show: !nodeStatsMode },
      ]
        .filter(g => g.show)
        .map((g, i) => (
          <Surface key={g.key} tilt delay={0.22 + i * 0.06} className={cn('flex flex-col items-center gap-5 p-6 md:col-span-2', nodeStatsMode ? 'lg:col-span-6' : 'lg:col-span-4')}>
            <div className="w-full">
              <Title icon={g.icon}>{g.title}</Title>
            </div>
            <Gauge value={g.value} size={156} />
            <p dir="ltr" className="text-muted-foreground min-h-5 text-sm">
              {g.used !== undefined ? (
                <>
                  <AnimatedNumber value={g.used} format={gb} className="text-foreground font-medium" /> / {gb(g.tot)} GB
                </>
              ) : (
                g.sub
              )}
            </p>
          </Surface>
        ))}
    </div>
  )
}
