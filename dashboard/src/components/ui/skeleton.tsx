import { cn } from '@/lib/utils'

function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn(
        'relative overflow-hidden rounded-xl bg-[hsl(var(--glass-border-soft))]',
        'before:animate-skeleton-shimmer before:absolute before:inset-0 before:-translate-x-full',
        'before:via-white/15 before:bg-gradient-to-r before:from-transparent before:to-transparent',
        'motion-reduce:before:animate-none',
        className,
      )}
      {...props}
    />
  )
}

export { Skeleton }
