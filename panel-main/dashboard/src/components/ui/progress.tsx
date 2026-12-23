import { cn } from '@/lib/utils'
import * as ProgressPrimitive from '@radix-ui/react-progress'
import * as React from 'react'

const Progress = React.forwardRef<
  React.ElementRef<typeof ProgressPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root> & {
    indicatorClassName?: string // New prop for custom indicator class
  }
>(({ className, value, indicatorClassName, ...props }, ref) => {
  // Start at 0, then slide to the real value so every bar "fills up" when it appears.
  const [shown, setShown] = React.useState(0)
  React.useEffect(() => {
    const id = requestAnimationFrame(() => setShown(value || 0))
    return () => cancelAnimationFrame(id)
  }, [value])
  return (
  <ProgressPrimitive.Root ref={ref} className={cn('relative h-2 w-full overflow-hidden rounded-full bg-[hsl(var(--glass-border-soft))]', className)} {...props}>
    <ProgressPrimitive.Indicator className={cn('bg-primary h-full w-full flex-1 transition-transform duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)]', indicatorClassName)} style={{ transform: `translateX(-${100 - shown}%)` }} />
  </ProgressPrimitive.Root>
  )
})

Progress.displayName = ProgressPrimitive.Root.displayName

export { Progress }
