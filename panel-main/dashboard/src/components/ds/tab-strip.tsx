import { SPRING } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { motion } from 'motion/react'

/** Segmented glass bar used by every tabbed section (nodes, settings, bulk, ...). */
export const tabStripClass = 'scrollbar-hide glass-panel mx-4 mb-3 flex w-fit max-w-[calc(100%-2rem)] gap-1 overflow-x-auto !rounded-full p-1.5'

export const tabButtonClass = (active: boolean) =>
  cn('relative isolate flex-shrink-0 rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-200', active ? 'text-primary-foreground' : 'text-muted-foreground hover:text-foreground')

/** The sliding highlight behind the active tab. `scope` keeps different strips from sharing an animation. */
export function TabPill({ scope }: { scope: string }) {
  return <motion.span layoutId={`tab-pill-${scope}`} transition={SPRING} className="bg-primary absolute inset-0 -z-10 rounded-full shadow-[0_8px_20px_-8px_hsl(var(--primary)/0.8),inset_0_1px_0_rgba(255,255,255,0.3)]" />
}

export const tabPillStatic = 'bg-primary shadow-[0_8px_20px_-8px_hsl(var(--primary)/0.8),inset_0_1px_0_rgba(255,255,255,0.3)]'
