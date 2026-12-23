import { AnimatedNumber } from '@/components/motion/animated-number'
import { cn } from '@/lib/utils'
import { motion } from 'motion/react'
import { useId } from 'react'

interface GaugeProps {
  value: number
  size?: number
  className?: string
  children?: React.ReactNode
}

const tone = (v: number) => (v >= 85 ? ['0 84% 62%', '12 90% 58%'] : v >= 65 ? ['38 95% 58%', '24 95% 56%'] : ['var(--primary)', '190 90% 60%'])

/** Ring gauge: the arc springs to its value, colour shifts toward amber/red as it fills. */
export function Gauge({ value, size = 150, className, children }: GaugeProps) {
  const id = useId()
  const v = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0))
  const [from, to] = tone(v)
  const color = (c: string) => (c.startsWith('var') ? `hsl(${c})` : `hsl(${c})`)

  return (
    <div className={cn('relative grid place-items-center', className)} style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90 overflow-visible" aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={color(from)} />
            <stop offset="100%" stopColor={color(to)} />
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r="50" fill="none" strokeWidth="9" stroke="hsl(var(--glass-border-soft))" />
        <motion.circle
          cx="60"
          cy="60"
          r="50"
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          stroke={`url(#${id})`}
          initial={{ pathLength: 0 }}
          animate={{ pathLength: Math.max(v / 100, 0.001) }}
          transition={{ type: 'spring', stiffness: 60, damping: 18, mass: 1 }}
          style={{ filter: `drop-shadow(0 0 7px ${color(from).replace(')', ' / 0.55)')})` }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        {children ?? (
          <span className="text-3xl font-semibold tracking-tight">
            <AnimatedNumber value={v} format={n => String(Math.round(n * 10) / 10)} />
            <span className="text-muted-foreground text-base">%</span>
          </span>
        )}
      </div>
    </div>
  )
}
