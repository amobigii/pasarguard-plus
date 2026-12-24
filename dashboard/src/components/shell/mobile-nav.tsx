import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { Menu } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import type { NavEntry } from './use-nav-model'

const PRIMARY = ['/', '/users', '/nodes', '/tunnels', '/hosts']

const matches = (pathname: string, url: string) => (url === '/' ? pathname === '/' : pathname === url || pathname.startsWith(url + '/'))
const isActive = (entry: NavEntry, pathname: string) => matches(pathname, entry.url) || !!entry.items?.some(child => matches(pathname, child.url))

/** Phone navigation: four labelled destinations and a sheet that lists everything. */
export function MobileNav({ items }: { items: NavEntry[] }) {
  const { t } = useTranslation()
  const pathname = useLocation().pathname
  const [open, setOpen] = useState(false)
  const primary = PRIMARY.map(url => items.find(item => (url === '/nodes' ? item.url.startsWith('/nodes') : item.url === url)))
    .filter((item): item is NavEntry => !!item)
    .slice(0, 4)
  const inPrimary = primary.some(item => isActive(item, pathname))
  const tab = 'flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[11px] leading-none font-medium transition-colors'

  return (
    <nav aria-label="Main" className="glass-popover fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-40 flex gap-1 rounded-3xl p-1.5 lg:hidden">
      {primary.map(item => (
        <Link key={item.url} to={item.url} aria-current={isActive(item, pathname) ? 'page' : undefined} className={cn(tab, isActive(item, pathname) ? 'bg-primary/15 text-primary' : 'text-muted-foreground')}>
          <item.icon className="size-5" />
          <span className="max-w-full truncate">{t(item.url === '/' ? 'mobileNav.home' : item.title)}</span>
        </Link>
      ))}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <button type="button" className={cn(tab, inPrimary ? 'text-muted-foreground' : 'bg-primary/15 text-primary')}>
            <Menu className="size-5" />
            <span className="max-w-full truncate">{t('mobileNav.more')}</span>
          </button>
        </SheetTrigger>
        <SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto rounded-t-3xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetHeader>
            <SheetTitle>{t('mobileNav.more')}</SheetTitle>
          </SheetHeader>
          {[{ title: '', entries: items.filter(item => !(item.items && item.items.length > 1)) }, ...items.filter(item => item.items && item.items.length > 1).map(item => ({ title: item.title, entries: item.items! }))].map(group => (
            <section key={group.title} className="mt-3">
              {group.title && <h3 className="text-muted-foreground mb-1.5 text-xs font-medium">{t(group.title)}</h3>}
              <div className="grid grid-cols-2 gap-2">
                {group.entries.map(entry => (
                  <Link
                    key={entry.url}
                    to={entry.url}
                    onClick={() => setOpen(false)}
                    className={cn('flex min-h-12 items-center gap-2.5 rounded-2xl border px-3 text-sm', pathname === entry.url ? 'bg-primary/15 text-primary border-primary/40' : 'text-foreground')}
                  >
                    <entry.icon className="size-4 shrink-0" />
                    <span className="min-w-0 leading-tight">{t(entry.title)}</span>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </SheetContent>
      </Sheet>
    </nav>
  )
}
