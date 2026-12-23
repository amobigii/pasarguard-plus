import { SPRING_SOFT } from '@/lib/motion'
import { AnimatePresence, motion } from 'motion/react'
import { useLocation, useOutlet } from 'react-router'

/** Tabbed sections keep the outer page still; only their inner content swaps. */
const outerKey = (pathname: string) => (pathname.startsWith('/settings') ? '/settings' : pathname.startsWith('/nodes') ? '/nodes' : pathname)

/** Route transitions with a real exit: the old page eases out before the new one springs in. */
export function AnimatedOutlet() {
  const outlet = useOutlet()
  const { pathname } = useLocation()

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={outerKey(pathname)}
        data-page
        className="flex min-h-0 w-full flex-1 flex-col"
        initial={{ opacity: 0, y: 26, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1, transition: { ...SPRING_SOFT, opacity: { duration: 0.35 } } }}
        exit={{ opacity: 0, y: -12, scale: 0.992, transition: { duration: 0.16, ease: [0.4, 0, 1, 1] } }}
      >
        {outlet}
      </motion.div>
    </AnimatePresence>
  )
}
