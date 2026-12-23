import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { PopoverContent } from '@/components/ui/popover'
import useDirDetection from '@/hooks/use-dir-detection'
import { SPRING, SPRING_SOFT, useMotionEnabled } from '@/lib/motion'
import { cn } from '@/lib/utils'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { AnimatePresence, MotionValue, motion, useMotionValue, useSpring, useTransform } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import type { NavEntry } from './use-nav-model'

const matches = (pathname: string, url: string, prefix?: boolean) => (url === '/' ? pathname === '/' : prefix ? pathname.startsWith(url) : pathname === url || pathname.startsWith(url + '/'))

const isActive = (entry: NavEntry, pathname: string) => (entry.items?.length ? entry.items.some(c => matches(pathname, c.url, c.matchPrefix)) || matches(pathname, entry.url) : matches(pathname, entry.url))

interface DockItemProps {
  entry: NavEntry
  active: boolean
  side: 'left' | 'right' | 'top'
  pillId: string
  mouse?: MotionValue<number>
}

function DockItem({ entry, active, side, pillId, mouse }: DockItemProps) {
  const { t } = useTranslation()
  const pathname = useLocation().pathname
  const ref = useRef<HTMLAnchorElement>(null)
  const idle = useMotionValue(9999)
  const source = mouse ?? idle
  const [open, setOpen] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const hasChildren = !!entry.items && entry.items.length > 1

  const distance = useTransform(source, v => {
    const r = ref.current?.getBoundingClientRect()
    return r ? v - (r.top + r.height / 2) : 9999
  })
  const raw = useTransform(distance, [-130, -48, 0, 48, 130], [1, 1.16, 1.5, 1.16, 1])
  const scale = useSpring(raw, { mass: 0.1, stiffness: 240, damping: 16 })

  const Icon = entry.icon
  const label = t(entry.title)
  const keepOpen = () => {
    window.clearTimeout(timer.current)
    setOpen(true)
  }
  const closeSoon = () => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setOpen(false), 140)
  }

  const link = (
    <Link
      ref={ref}
      to={entry.url}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      onPointerEnter={e => hasChildren && e.pointerType === 'mouse' && keepOpen()}
      onPointerLeave={e => hasChildren && e.pointerType === 'mouse' && closeSoon()}
      onClick={e => {
        if (hasChildren && window.matchMedia('(hover: none)').matches && !open) {
          e.preventDefault()
          setOpen(true)
        } else {
          setOpen(false)
        }
      }}
      className="focus-visible:ring-primary group relative grid size-11 shrink-0 place-items-center rounded-2xl outline-none focus-visible:ring-2"
    >
      {active && <motion.span layoutId={pillId} transition={SPRING} className="bg-primary/20 ring-primary/40 absolute inset-0 rounded-2xl shadow-[0_0_28px_-6px_hsl(var(--primary)/0.85)] ring-1" />}
      <motion.span style={{ scale: mouse ? scale : 1 }} whileTap={{ scale: 0.88 }} className="relative grid place-items-center">
        <Icon className={cn('size-5 transition-colors duration-200', active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground')} />
      </motion.span>
    </Link>
  )

  if (hasChildren) {
    return (
      <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
        <PopoverPrimitive.Anchor asChild>{link}</PopoverPrimitive.Anchor>
        <PopoverContent side={side} align="center" sideOffset={16} className="w-60 rounded-2xl p-2" onOpenAutoFocus={e => e.preventDefault()} onPointerEnter={keepOpen} onPointerLeave={closeSoon}>
          <p className="text-muted-foreground px-3 pt-1 pb-2 text-[11px] font-medium tracking-wider uppercase">{label}</p>
          <AnimatePresence>
            {open &&
              entry.items!.map((child, i) => {
                const ChildIcon = child.icon
                const childActive = matches(pathname, child.url, child.matchPrefix)
                return (
                  <motion.div key={child.url} initial={{ opacity: 0, x: side === 'right' ? -10 : 10 }} animate={{ opacity: 1, x: 0 }} transition={{ ...SPRING_SOFT, delay: i * 0.035 }}>
                    <Link
                      to={child.url}
                      onClick={() => setOpen(false)}
                      className={cn('flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors', childActive ? 'bg-primary/15 text-primary' : 'text-foreground/80 hover:bg-[hsl(var(--glass-bg-hover))] hover:text-foreground')}
                    >
                      <ChildIcon className="size-4" />
                      <span className="truncate">{t(child.title)}</span>
                    </Link>
                  </motion.div>
                )
              })}
          </AnimatePresence>
        </PopoverContent>
      </PopoverPrimitive.Root>
    )
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side={side} sideOffset={14}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

export function Dock({ items }: { items: NavEntry[] }) {
  const dir = useDirDetection()
  const enabled = useMotionEnabled()
  const { pathname } = useLocation()
  const mouse = useMotionValue(9999)
  const mobileRef = useRef<HTMLElement>(null)
  const sideDesktop = dir === 'rtl' ? 'left' : 'right'

  useEffect(() => {
    mobileRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: enabled ? 'smooth' : 'auto' })
  }, [pathname, enabled])

  return (
    <TooltipProvider delayDuration={0}>
      {/* Desktop: floating vertical dock with magnification */}
      <motion.nav
        aria-label="Main"
        initial={enabled ? { opacity: 0, x: dir === 'rtl' ? 56 : -56, scale: 0.9 } : false}
        animate={{ opacity: 1, x: 0, scale: 1 }}
        transition={SPRING_SOFT}
        onPointerMove={e => e.pointerType === 'mouse' && mouse.set(e.clientY)}
        onPointerLeave={() => mouse.set(9999)}
        className="glass-popover fixed inset-y-0 start-4 z-40 my-auto hidden h-fit max-h-[calc(100dvh-2rem)] flex-col gap-1.5 overflow-y-auto rounded-[30px] p-2.5 [scrollbar-width:none] lg:flex [&::-webkit-scrollbar]:hidden"
      >
        {items.map(entry => (
          <DockItem key={entry.url + entry.title} entry={entry} active={isActive(entry, pathname)} side={sideDesktop} pillId="dock-pill-d" mouse={mouse} />
        ))}
      </motion.nav>

      {/* Mobile: bottom dock, swipe sideways */}
      <motion.nav
        ref={mobileRef}
        aria-label="Main"
        initial={enabled ? { opacity: 0, y: 90 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING_SOFT}
        className="glass-popover fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex gap-1 overflow-x-auto rounded-[28px] p-2 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden"
      >
        {items.map(entry => (
          <DockItem key={entry.url + entry.title} entry={entry} active={isActive(entry, pathname)} side="top" pillId="dock-pill-m" />
        ))}
      </motion.nav>
    </TooltipProvider>
  )
}
