import { cn } from '@/lib/utils'
import { EASE_OUT } from '@/lib/motion'
import { motion } from 'motion/react'
import { ReactNode, memo } from 'react'
import { useLocation } from 'react-router'

interface PageTransitionProps {
  children: ReactNode
  duration?: number
  delay?: number
  isContentTransition?: boolean
  className?: string
}

/** Tabbed sections (settings, nodes) keep their outer shell still; only the inner content animates. */
const outerKey = (pathname: string) => (pathname.startsWith('/settings') ? '/settings' : pathname.startsWith('/nodes') ? '/nodes' : pathname)

export default memo(function PageTransition({ children, isContentTransition = false, className }: PageTransitionProps) {
  const { pathname } = useLocation()
  const key = isContentTransition ? pathname : outerKey(pathname)

  return (
    <motion.div
      key={key}
      data-page
      className={cn('w-full', className)}
      initial={{ opacity: 0, y: 16, scale: 0.992 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: isContentTransition ? 0.3 : 0.42, ease: EASE_OUT }}
    >
      {children}
    </motion.div>
  )
})
