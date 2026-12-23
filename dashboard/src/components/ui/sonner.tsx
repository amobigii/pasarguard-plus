import { useTheme } from '@/app/providers/theme-provider'
import { Toaster as Sonner } from 'sonner'
import useDirDetection from '@/hooks/use-dir-detection'
import type { CSSProperties } from 'react'

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme()
  const dir = useDirDetection()

  return (
    <Sonner
      theme={resolvedTheme as ToasterProps['theme']}
      className="toaster group font-body"
      dir={dir}
      style={
        {
          '--normal-bg': 'hsl(var(--glass-bg-strong))',
          '--normal-border': 'hsl(var(--glass-border))',
          '--normal-text': 'hsl(var(--foreground))',
          '--normal-bg-hover': 'hsl(var(--glass-bg-hover))',
          '--normal-border-hover': 'hsl(var(--glass-border))',
          ...props.style,
        } as CSSProperties
      }
      toastOptions={{
        style: { borderRadius: '1.25rem' },
        classNames: {
          toast: 'group font-body toast backdrop-blur-xl group-[.toaster]:bg-[hsl(var(--glass-bg-strong))] group-[.toaster]:text-foreground group-[.toaster]:border-[hsl(var(--glass-border))] group-[.toaster]:shadow-2xl',
          description: 'group-[.toast]:text-muted-foreground',
          actionButton: 'group-[.toast]:bg-primary group-[.toast]:text-primary-foreground',
          cancelButton: 'group-[.toast]:bg-muted group-[.toast]:text-muted-foreground',
          success: 'group-[.toast]:!bg-emerald-500/15 group-[.toast]:!border-emerald-500/35 group-[.toast]:text-foreground',
          error: 'group-[.toast]:!bg-rose-500/15 group-[.toast]:!border-rose-500/35 group-[.toast]:text-foreground',
          warning: 'group-[.toast]:!bg-amber-500/15 group-[.toast]:!border-amber-500/35 group-[.toast]:text-foreground',
        },
      }}
      {...props}
      position="top-center"
    />
  )
}

export { Toaster }
