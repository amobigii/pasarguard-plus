import { ReactNode } from 'react'
import { Dock } from './dock'
import { KeyboardNav } from './keyboard-nav'
import { TopBar } from './top-bar'
import { useNavModel } from './use-nav-model'

export function AppShell({ children }: { children: ReactNode }) {
  const { navMain } = useNavModel()

  return (
    <div className="relative flex min-h-svh w-full flex-col">
      <Dock items={navMain} />
      <KeyboardNav items={navMain} />
      <div className="flex min-w-0 flex-1 flex-col pb-28 lg:ps-[104px] lg:pb-10">
        <TopBar />
        <main className="mx-auto flex w-full max-w-[1500px] min-w-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  )
}
