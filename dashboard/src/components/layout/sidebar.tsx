import { Language } from '@/components/common/language'
import { MotionToggle } from '@/components/common/motion-toggle'
import { ThemeToggle } from '@/components/common/theme-toggle'
import { NavMain } from '@/components/layout/nav-main'
import { NavUser } from '@/components/layout/nav-user'
import { SidebarTriggerWithBadge } from '@/components/layout/sidebar-trigger-with-badge'
import { Button } from '@/components/ui/button'
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarMenu, SidebarMenuItem, SidebarRail, useSidebar } from '@/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { useAdmin } from '@/hooks/use-admin'
import useDirDetection from '@/hooks/use-dir-detection'
import { useSystemVersion } from '@/hooks/use-system-version'
import { cn } from '@/lib/utils'
import { canReadResourcePage, hasPermission, hasScopeAll, isOwner } from '@/utils/rbac'
import {
  ArrowUpDown,
  Bell,
  Calendar,
  ChevronsLeft,
  ChevronsRight,
  Cpu,
  Database,
  FileCode2,
  FileUser,
  Fingerprint,
  Group,
  Key,
  Layers,
  LayoutDashboardIcon,
  LayoutTemplate,
  ListTodo,
  Lock,
  Logs,
  Network,
  Palette,
  PieChart,
  Send,
  Settings,
  Settings2,
  Share2Icon,
  UserCog,
  UserKey,
  UserPlus,
  UsersIcon,
  Webhook,
} from 'lucide-react'
import * as React from 'react'
import { useCallback, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const isRTL = useDirDetection() === 'rtl'
  const { t } = useTranslation()
  const { admin } = useAdmin()
  const canReadSystem = hasPermission(admin, 'system', 'read')
  const canReadHosts = canReadResourcePage(admin, 'hosts')
  const canReadGroups = canReadResourcePage(admin, 'groups')
  const canReadAdmins = canReadResourcePage(admin, 'admins')
  const canReadApiKeys = canReadResourcePage(admin, 'api_keys')
  const canReadNodes = canReadResourcePage(admin, 'nodes')
  const canReadCores = canReadResourcePage(admin, 'cores')
  const canReadTemplates = canReadResourcePage(admin, 'templates')
  const canReadClientTemplates = canReadResourcePage(admin, 'client_templates')
  const canReadNodeLogs = hasPermission(admin, 'nodes', 'logs')
  const canBulkCreateFromTemplate = hasPermission(admin, 'users', 'create') && canReadTemplates
  const canBulkUpdateUsers = hasScopeAll(admin, 'users', 'update')
  const nodeNavItems = [
    ...(canReadNodes
      ? [
          {
            title: 'nodes.title',
            url: '/nodes',
            icon: Share2Icon,
          },
        ]
      : []),
    ...(isOwner(admin)
      ? [
          {
            title: 'servers.title',
            url: '/nodes/servers',
            icon: Network,
          },
        ]
      : []),
    ...(canReadCores
      ? [
          {
            title: 'settings.cores.title',
            url: '/nodes/cores',
            icon: Cpu,
            matchPrefix: true,
          },
          {
            title: 'nodes.wireguard.title',
            url: '/nodes/wireguard',
            icon: Network,
          },
        ]
      : []),
    ...(canReadNodeLogs
      ? [
          {
            title: 'nodes.logs.title',
            url: '/nodes/logs',
            icon: Logs,
          },
        ]
      : []),
  ]
  const templateNavItems = [
    ...(canReadTemplates
      ? [
          {
            title: 'templates.userTemplates',
            url: '/templates/user',
            icon: FileUser,
          },
        ]
      : []),
    ...(canReadClientTemplates
      ? [
          {
            title: 'templates.clientTemplates',
            url: '/templates/client',
            icon: FileCode2,
          },
        ]
      : []),
  ]
  const { currentVersion: systemVersion } = useSystemVersion({ enabled: canReadSystem })
  const { setOpenMobile, openMobile, state, isMobile, toggleSidebar } = useSidebar()
  const displayVersion = canReadSystem && systemVersion ? `(v${systemVersion})` : ''
  const touchStartX = useRef<number | null>(null)
  const touchEndX = useRef<number | null>(null)
  const minSwipeDistance = 50
  const edgeThreshold = 50 // Distance from edge to detect edge swipe

  const handleTouchStart = (e: TouchEvent) => {
    touchEndX.current = null
    touchStartX.current = e.touches[0].clientX
  }

  const handleTouchMove = (e: TouchEvent) => {
    touchEndX.current = e.touches[0].clientX
  }

  const handleTouchEnd = useCallback(() => {
    if (!touchStartX.current || !touchEndX.current) return

    const distance = touchStartX.current - touchEndX.current
    const isLeftSwipe = distance > minSwipeDistance
    const isRightSwipe = distance < -minSwipeDistance
    const isFromRightEdge = touchStartX.current > window.innerWidth - edgeThreshold

    // Only handle swipes that start from the right edge
    if (isFromRightEdge) {
      if (isLeftSwipe && !openMobile) {
        setOpenMobile(true)
      } else if (isRightSwipe && openMobile) {
        setOpenMobile(false)
      }
    }

    // Reset touch positions
    touchStartX.current = null
    touchEndX.current = null
  }, [openMobile, setOpenMobile])

  useEffect(() => {
    // Add touch event listeners to the document
    document.addEventListener('touchstart', handleTouchStart, { passive: true })
    document.addEventListener('touchmove', handleTouchMove, { passive: true })
    document.addEventListener('touchend', handleTouchEnd)

    // Cleanup
    return () => {
      document.removeEventListener('touchstart', handleTouchStart)
      document.removeEventListener('touchmove', handleTouchMove)
      document.removeEventListener('touchend', handleTouchEnd)
    }
  }, [handleTouchEnd])

  const data = {
    user: {
      name: admin?.username || 'Admin',
    },
    navMain: [
      ...(canReadSystem
        ? [
            {
              title: 'dashboard',
              url: '/',
              icon: LayoutDashboardIcon,
            },
          ]
        : []),
      ...(hasPermission(admin, 'users', 'read')
        ? [
            {
              title: 'users',
              url: '/users',
              icon: UsersIcon,
            },
          ]
        : []),
      ...(hasPermission(admin, 'nodes', 'stats')
        ? [
            {
              title: 'statistics',
              url: '/statistics',
              icon: PieChart,
            },
          ]
        : []),
      ...(canReadHosts
        ? [
            {
              title: 'hosts',
              url: '/hosts',
              icon: ListTodo,
            },
          ]
        : []),
      ...(canReadGroups
        ? [
            {
              title: 'groups',
              url: '/groups',
              icon: Group,
            },
          ]
        : []),
      ...(canReadAdmins
        ? [
            {
              title: 'admins.title',
              url: '/admins',
              icon: UserCog,
            },
          ]
        : []),
      ...(isOwner(admin)
        ? [
            {
              title: 'adminRoles.title',
              url: '/admin-roles',
              icon: UserKey,
            },
          ]
        : []),
      ...(canReadApiKeys
        ? [{
            title: 'apiKeys.title',
            url: '/api-keys',
            icon: Key,
          }]
        : []),
      ...(isOwner(admin) ? [{ title: 'tunnels.title', url: '/tunnels', icon: Network }] : []),
      ...(nodeNavItems.length > 0
        ? [
            {
              title: 'nodes.title',
              url: nodeNavItems[0].url,
              icon: Share2Icon,
              items: nodeNavItems,
            },
          ]
        : []),
      ...(templateNavItems.length > 0
        ? [
            {
              title: 'templates.title',
              url: templateNavItems[0].url,
              icon: LayoutTemplate,
              items: templateNavItems,
            },
          ]
        : []),
      ...(canBulkCreateFromTemplate || canBulkUpdateUsers
        ? [
            {
              title: 'bulk.title',
              url: '/bulk',
              icon: Layers,
              items: [
                ...(canBulkCreateFromTemplate
                  ? [
                      {
                        title: 'bulk.createUsers',
                        url: '/bulk',
                        icon: UserPlus,
                      },
                    ]
                  : []),
                ...(canBulkUpdateUsers
                  ? [
                      {
                        title: 'bulk.groups',
                        url: '/bulk/groups',
                        icon: Group,
                      },
                      {
                        title: 'bulk.expireDate',
                        url: '/bulk/expire',
                        icon: Calendar,
                      },
                      {
                        title: 'bulk.dataLimit',
                        url: '/bulk/data',
                        icon: ArrowUpDown,
                      },
                      {
                        title: 'bulk.proxySettings',
                        url: '/bulk/proxy',
                        icon: Lock,
                      },
                    ]
                  : []),
              ],
            },
          ]
        : []),
      {
        title: 'settings.title',
        url: '/settings',
        icon: Settings2,
        items: [
          ...(hasPermission(admin, 'settings', 'read_general') && hasPermission(admin, 'settings', 'update')
            ? [
                {
                  title: 'settings.general.title',
                  url: '/settings/general',
                  icon: Settings,
                },
              ]
            : []),
          ...(hasPermission(admin, 'settings', 'read') && hasPermission(admin, 'settings', 'update')
            ? [
                {
                  title: 'settings.notifications.title',
                  url: '/settings/notifications',
                  icon: Bell,
                },
                {
                  title: 'settings.subscriptions.title',
                  url: '/settings/subscriptions',
                  icon: ListTodo,
                },
                {
                  title: 'settings.hwid.title',
                  url: '/settings/hwid',
                  icon: Fingerprint,
                },
                {
                  title: 'settings.telegram.title',
                  url: '/settings/telegram',
                  icon: Send,
                },
                {
                  title: 'settings.webhook.title',
                  url: '/settings/webhook',
                  icon: Webhook,
                },
                {
                  title: 'settings.cleanup.title',
                  url: '/settings/cleanup',
                  icon: Database,
                },
              ]
            : []),
          {
            title: 'theme.title',
            url: '/settings/theme',
            icon: Palette,
          },
        ],
      },
    ],
  }

  const toggleLabel = state === 'collapsed' ? t('sidebar.expand') : t('sidebar.collapse')

  return (
    <>
      <div className="sticky top-0 z-30 shrink-0 lg:hidden">
        <div className="glass-bar">
          <div className="h-[env(safe-area-inset-top)]" />
          <div className="flex items-center justify-between px-4 py-3">
            <span dir="ltr" className="text-muted-foreground text-xs">{displayVersion}</span>
            <SidebarTriggerWithBadge showUpdateBadge={false} />
          </div>
        </div>
      </div>
      <Sidebar variant="floating" collapsible="icon" {...props} side={isRTL ? 'right' : 'left'}>
        <SidebarRail />
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              {!isMobile ? (
                <div className={cn('flex items-center', state === 'collapsed' ? 'justify-center' : 'justify-between px-2')}>
                  {state !== 'collapsed' && <span dir="ltr" className="text-muted-foreground truncate text-xs">{displayVersion}</span>}
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button variant="ghost" size="icon" className="glass-control h-8 w-8 shrink-0 rounded-full" onClick={toggleSidebar}>
                          {state === 'collapsed' ? <ChevronsRight className={cn('h-4 w-4', isRTL && 'scale-x-[-1]')} /> : <ChevronsLeft className={cn('h-4 w-4', isRTL && 'scale-x-[-1]')} />}
                          <span className="sr-only">{toggleLabel}</span>
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side={isRTL ? 'left' : 'right'}>
                        <p>{toggleLabel}</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
              ) : null}
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          <NavMain items={data.navMain} />
          <div className="mt-auto flex items-center justify-end gap-2 px-2 pb-2">
            {(state !== 'collapsed' || isMobile) && (
              <>
                <MotionToggle />
                <Language />
                <ThemeToggle />
              </>
            )}
          </div>
        </SidebarContent>
        <SidebarFooter>
          <NavUser admin={admin} username={data?.user} />
        </SidebarFooter>
      </Sidebar>
    </>
  )
}
