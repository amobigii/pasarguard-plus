import { SPRING_SOFT, useMotionEnabled } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react'
import { ComponentProps, PointerEvent, useRef } from 'react'

type SurfaceProps = ComponentProps<typeof motion.div> & {
  /** Delay (seconds) of the entrance, used to cascade tiles. */
  delay?: number
  /** Subtle 3D tilt that follows the pointer (mouse only). */
  tilt?: boolean
}

/**
 * The base tile of the new UI: layered glass, a light spotlight that follows the pointer,
 * a spring entrance and an optional 3D tilt. Everything runs on transform/opacity.
 */
export function Surface({ className, delay = 0, tilt = false, children, style, onPointerMove, onPointerLeave, ...props }: SurfaceProps) {
  const ref = useRef<HTMLDivElement>(null)
  const enabled = useMotionEnabled()
  const px = useMotionValue(0.5)
  const py = useMotionValue(0.5)
  const rotateX = useSpring(useTransform(py, [0, 1], [4, -4]), { stiffness: 180, damping: 18 })
  const rotateY = useSpring(useTransform(px, [0, 1], [-4, 4]), { stiffness: 180, damping: 18 })

  const handleMove = (e: PointerEvent<HTMLDivElement>) => {
    onPointerMove?.(e as never)
    if (e.pointerType !== 'mouse' || !ref.current) return
    const r = ref.current.getBoundingClientRect()
    ref.current.style.setProperty('--mx', `${e.clientX - r.left}px`)
    ref.current.style.setProperty('--my', `${e.clientY - r.top}px`)
    px.set((e.clientX - r.left) / r.width)
    py.set((e.clientY - r.top) / r.height)
  }

  const handleLeave = (e: PointerEvent<HTMLDivElement>) => {
    onPointerLeave?.(e as never)
    px.set(0.5)
    py.set(0.5)
  }

  return (
    <motion.div
      ref={ref}
      className={cn('surface', className)}
      initial={enabled ? { opacity: 0, y: 28, scale: 0.95 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...SPRING_SOFT, delay, opacity: { duration: 0.5, delay } }}
      whileHover={enabled ? { y: -3 } : undefined}
      style={{ ...style, ...(tilt && enabled ? { rotateX, rotateY, transformPerspective: 900 } : null) }}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      {...props}
    >
      {children}
    </motion.div>
  )
}
