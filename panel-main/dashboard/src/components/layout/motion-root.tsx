import { applyMotionAttribute, useMotionEnabled } from '@/lib/motion'
import { applyTint } from '@/lib/tint'
import { MotionConfig } from 'motion/react'
import { ReactNode, useEffect } from 'react'

/** Applies the animation preference app-wide (JS animations + CSS animations via html[data-motion]). */
export function MotionRoot({ children }: { children: ReactNode }) {
  const enabled = useMotionEnabled()

  useEffect(() => {
    applyMotionAttribute(enabled ? 'on' : 'off')
  }, [enabled])

  useEffect(() => {
    applyTint()
  }, [])

  useEffect(() => {
    if (!enabled) return
    let raf = 0
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const target = e.target as Element | null
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const el = target?.closest?.('.glass-panel') as HTMLElement | null
        if (!el) return
        const r = el.getBoundingClientRect()
        el.style.setProperty('--mx', `${e.clientX - r.left}px`)
        el.style.setProperty('--my', `${e.clientY - r.top}px`)
      })
    }
    document.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      document.removeEventListener('pointermove', onMove)
      cancelAnimationFrame(raf)
    }
  }, [enabled])

  return <MotionConfig reducedMotion={enabled ? 'never' : 'always'}>{children}</MotionConfig>
}
