import { useAdmin } from '@/hooks/use-admin'
import { useSystemVersion } from '@/hooks/use-system-version'
import { canReadResourcePage, hasPermission, hasScopeAll, isOwner } from '@/utils/rbac'
import {
  ArrowUpDown,
  Bell,
  Calendar,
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
import type { LucideIcon } from 'lucide-react'

export type NavChild = { title: string; url: string; icon: LucideIcon; matchPrefix?: boolean }
export type NavEntry = { title: string; url: string; icon: LucideIcon; items?: NavChild[] }

/** Single source of truth for navigation: which sections this admin can see (same rules as before). */
export function useNavModel() {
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
  const displayVersion = canReadSystem && systemVersion ? `v${systemVersion}` : ''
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
  return { navMain: data.navMain as NavEntry[], user: data.user, displayVersion, admin }
}
