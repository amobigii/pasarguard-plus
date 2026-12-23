import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { SPRING } from '@/lib/motion'
import { AnimatePresence, motion } from 'motion/react'
import { Keyboard } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import type { NavEntry } from './use-nav-model'

/** "g" then a letter jumps to a page. Only pages this admin can see are reachable. */
const KEYS: { key: string; url: string; label: string }[] = [
  { key: 'd', url: '/', label: 'Dashboard' },
  { key: 'u', url: '/users', label: 'Users' },
  { key: 's', url: '/statistics', label: 'Statistics' },
  { key: 'h', url: '/hosts', label: 'Hosts' },
  { key: 'g', url: '/groups', label: 'Groups' },
  { key: 'a', url: '/admins', label: 'Admins' },
  { key: 'r', url: '/admin-roles', label: 'Admin Roles' },
  { key: 'k', url: '/api-keys', label: 'API Keys' },
  { key: 'n', url: '/nodes', label: 'Nodes' },
  { key: 't', url: '/templates/user', label: 'Templates' },
  { key: 'b', url: '/bulk/create', label: 'Bulk' },
  { key: 'c', url: '/settings/general', label: 'Settings' },
]

const isTyping = (el: EventTarget | null) => {
  const n = el as HTMLElement | null
  if (!n) return false
  const tag = n.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || n.isContentEditable || !!n.closest?.('.monaco-editor, .ace_editor')
}

export function KeyboardNav({ items }: { items: NavEntry[] }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [armed, setArmed] = useState(false)
  const [help, setHelp] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  const allowed = useMemo(() => {
    const urls = new Set<string>()
    for (const e of items) {
      urls.add(e.url)
      e.items?.forEach(c => urls.add(c.url))
    }
    return KEYS.filter(k => urls.has(k.url) || [...urls].some(u => u.startsWith(k.url.replace(/\/(user|create|general)$/, '')) && k.url !== '/'))
  }, [items])

  useEffect(() => {
    const disarm = () => {
      window.clearTimeout(timer.current)
      setArmed(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]') && e.key !== 'Escape') return
      if (e.key === '?') {
        e.preventDefault()
        setHelp(h => !h)
        return
      }
      if (armed) {
        const hit = allowed.find(k => k.key === e.key.toLowerCase())
        disarm()
        if (hit) {
          e.preventDefault()
          navigate(hit.url)
        }
        return
      }
      if (e.key.toLowerCase() === 'g' && !e.shiftKey) {
        setArmed(true)
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(disarm, 1400)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.clearTimeout(timer.current)
    }
  }, [armed, allowed, navigate])

  return (
    <>
      <AnimatePresence>
        {armed && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={SPRING}
            className="glass-popover fixed bottom-6 left-1/2 z-[60] hidden max-w-[min(92vw,720px)] -translate-x-1/2 flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-3xl px-5 py-3 text-xs lg:flex"
          >
            <span className="text-muted-foreground font-medium">{t('shortcuts.goTo', { defaultValue: 'Go to' })}</span>
            {allowed.map(k => (
              <span key={k.key} className="flex items-center gap-1.5">
                <kbd className="bg-primary/20 text-primary rounded-md px-1.5 py-0.5 font-mono font-semibold uppercase">{k.key}</kbd>
                <span>{k.label}</span>
              </span>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className="max-w-md">
          <div className="flex items-center gap-3">
            <div className="from-primary grid size-11 place-items-center rounded-2xl bg-gradient-to-br to-cyan-400 text-white">
              <Keyboard className="size-5" />
            </div>
            <div>
              <DialogTitle>{t('shortcuts.title', { defaultValue: 'Keyboard shortcuts' })}</DialogTitle>
              <DialogDescription>{t('shortcuts.subtitle', { defaultValue: 'Press G, then a letter' })}</DialogDescription>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 pt-2 text-sm">
            <div className="col-span-2 flex items-center justify-between">
              <span className="text-muted-foreground">{t('shortcuts.palette', { defaultValue: 'Command palette' })}</span>
              <kbd className="bg-foreground/10 rounded-md px-2 py-0.5 font-mono text-xs">Ctrl K</kbd>
            </div>
            <div className="col-span-2 flex items-center justify-between">
              <span className="text-muted-foreground">{t('shortcuts.thisHelp', { defaultValue: 'This help' })}</span>
              <kbd className="bg-foreground/10 rounded-md px-2 py-0.5 font-mono text-xs">?</kbd>
            </div>
            {allowed.map(k => (
              <div key={k.key} className="flex items-center justify-between gap-3">
                <span className="truncate">{k.label}</span>
                <span className="flex shrink-0 items-center gap-1">
                  <kbd className="bg-foreground/10 rounded-md px-1.5 py-0.5 font-mono text-xs">G</kbd>
                  <kbd className="bg-primary/20 text-primary rounded-md px-1.5 py-0.5 font-mono text-xs uppercase">{k.key}</kbd>
                </span>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
