import { Language } from '@/components/common/language'
import { MotionToggle } from '@/components/common/motion-toggle'
import { ThemeToggle } from '@/components/common/theme-toggle'
import { NavUser } from '@/components/layout/nav-user'
import { useCommandPaletteStore } from '@/hooks/use-command-palette-store'
import { SPRING_SOFT, useMotionEnabled } from '@/lib/motion'
import { motion } from 'motion/react'
import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavModel } from './use-nav-model'

export function TopBar() {
  const { t } = useTranslation()
  const enabled = useMotionEnabled()
  const setOpen = useCommandPaletteStore(s => s.setOpen)
  const { user, admin, displayVersion } = useNavModel()
  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform)

  return (
    <motion.div
      initial={enabled ? { opacity: 0, y: -24 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...SPRING_SOFT, delay: 0.1 }}
      className="sticky top-3 z-30 mx-auto flex w-full max-w-[1500px] items-center gap-2 px-3 pt-3 sm:px-4"
    >
      <motion.button
        type="button"
        whileHover={enabled ? { scale: 1.015 } : undefined}
        whileTap={enabled ? { scale: 0.97 } : undefined}
        onClick={() => setOpen(true)}
        className="glass-panel text-muted-foreground hover:text-foreground flex h-11 min-w-0 flex-1 items-center gap-3 rounded-full! px-4 text-sm transition-colors sm:max-w-md"
      >
        <Search className="size-4 shrink-0" />
        <span className="truncate">{t('quickActions.title', { defaultValue: 'Quick Actions' })}</span>
        <kbd className="bg-foreground/5 ms-auto hidden rounded-md px-1.5 py-0.5 font-mono text-[10px] sm:inline">{isMac ? '⌘' : 'Ctrl'} K</kbd>
      </motion.button>

      <div className="glass-panel ms-auto flex h-11 items-center gap-1.5 rounded-full! p-1.5">
        {displayVersion && (
          <span dir="ltr" className="text-muted-foreground hidden px-2 text-[11px] sm:inline">
            {displayVersion}
          </span>
        )}
        <MotionToggle />
        <Language />
        <ThemeToggle />
        <NavUser username={user} admin={admin} compact />
      </div>
    </motion.div>
  )
}
