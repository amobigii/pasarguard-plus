import { CommandPalette } from '@/components/layout/command-palette'
import RouteGuard from '@/components/layout/route-guard'
import { TopLoadingBar } from '@/components/layout/top-loading-bar'
import { AnimatedOutlet } from '@/components/shell/animated-outlet'
import { AppShell } from '@/components/shell/app-shell'
import { SidebarProvider } from '@/components/ui/sidebar'
import { getCurrentAdmin } from '@/service/api'
import { isAuthenticationError } from '@/utils/error-utils'

export const clientLoader = async (): Promise<any> => {
  try {
    const response = await getCurrentAdmin()
    return response
  } catch (error) {
    if (isAuthenticationError(error)) {
      throw Response.redirect('/login')
    }

    throw error
  }
}

export default function DashboardLayout() {
  return (
    <SidebarProvider>
      <RouteGuard>
        <TopLoadingBar />
        <CommandPalette />
        <AppShell>
          <AnimatedOutlet />
        </AppShell>
      </RouteGuard>
    </SidebarProvider>
  )
}
