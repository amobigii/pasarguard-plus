import { useMotionEnabled } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { animate } from 'motion/react'
import { useEffect, useRef } from 'react'

interface AnimatedNumberProps {
  value: number
  /** Turns the interpolated number into text (e.g. formatBytes). Defaults to a rounded integer. */
  format?: (value: number) => string
  duration?: number
  className?: string
}

const defaultFormat = (v: number) => String(Math.round(v))

/** Counts smoothly from the previous value (0 on first render) to `value`. Updates the DOM directly, no re-renders per frame. */
export function AnimatedNumber({ value, format = defaultFormat, duration = 1.1, className }: AnimatedNumberProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const from = useRef(0)
  const enabled = useMotionEnabled()
  const fmt = useRef(format)
  fmt.current = format

  useEffect(() => {
    const node = ref.current
    if (!node) return
    const target = Number.isFinite(value) ? value : 0
    if (!enabled) {
      node.textContent = fmt.current(target)
      from.current = target
      return
    }
    const controls = animate(from.current, target, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: v => {
        from.current = v
        node.textContent = fmt.current(v)
      },
    })
    return () => controls.stop()
  }, [value, duration, enabled])

  return (
    <span ref={ref} dir="ltr" className={cn('inline-block tabular-nums [unicode-bidi:isolate]', className)}>
      {format(0)}
    </span>
  )
}
