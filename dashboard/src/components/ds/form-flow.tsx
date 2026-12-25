import { Button } from '@/components/ui/button'
import { DialogDescription, DialogTitle } from '@/components/ui/dialog'
import useDirDetection from '@/hooks/use-dir-detection'
import { SPRING, SPRING_SOFT } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { ReactNode, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FieldValues, UseFormReturn } from 'react-hook-form'

export interface FlowStep {
  id: string
  title: ReactNode
  icon: LucideIcon
  /** Top-level form field names that live in this step (used to jump to the step that has an error). */
  fields?: string[]
  hint?: string
  hidden?: boolean
  content: ReactNode
}

interface FormFlowProps<T extends FieldValues> {
  form: UseFormReturn<T>
  icon: LucideIcon
  title: ReactNode
  description?: string
  steps: FlowStep[]
  /** The existing action buttons (cancel / create / ...), kept exactly as the form had them. */
  footer: ReactNode
  /** Height of the scrolling body. */
  bodyClassName?: string
}

/**
 * New form layout for every create/edit dialog: a step rail on the side, one focused step at a time
 * that slides in the direction you move, a persistent action bar, and automatic jump to the step
 * that has a validation error. The form fields themselves (and all their logic) are untouched.
 */
export function FormFlow<T extends FieldValues>({ form, icon: Icon, title, description, steps, footer, bodyClassName }: FormFlowProps<T>) {
  const { t } = useTranslation()
  const dir = useDirDetection()
  const visible = steps.filter(s => !s.hidden)
  const [index, setIndex] = useState(0)
  const [direction, setDirection] = useState(1)
  const [visited, setVisited] = useState<Set<string>>(() => new Set([visible[0]?.id]))
  const bodyRef = useRef<HTMLDivElement>(null)

  const safeIndex = Math.min(index, visible.length - 1)
  const step = visible[safeIndex]
  const errors = form.formState.errors as Record<string, unknown>
  const hasError = (s: FlowStep) => !!s.fields?.some(f => f in errors)

  const goTo = (i: number) => {
    const next = Math.max(0, Math.min(visible.length - 1, i))
    setDirection(next >= safeIndex ? 1 : -1)
    setIndex(next)
    setVisited(v => new Set(v).add(visible[next].id))
    bodyRef.current?.scrollTo({ top: 0 })
  }

  // After a failed submit, take the user to the first step that has an error.
  const submitCount = form.formState.submitCount
  useEffect(() => {
    if (!submitCount) return
    const i = visible.findIndex(hasError)
    if (i >= 0 && i !== safeIndex) goTo(i)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitCount])

  const Chevron = dir === 'rtl' ? ChevronRight : ChevronLeft
  const ChevronNext = dir === 'rtl' ? ChevronLeft : ChevronRight

  // Simple dialogs (one section): a compact frame with a header row instead of a step rail.
  if (visible.length === 1) {
    return (
      <div className="flex max-h-[calc(100dvh-1rem)] min-w-0 flex-col" dir={dir}>
        <div className="flex items-center gap-3 px-6 pt-6 pe-14 lg:px-8 lg:pt-8">
          <div className="from-primary grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br to-cyan-400 text-white shadow-[0_10px_24px_-10px_hsl(var(--primary)/0.9)]">
            <Icon className="size-5" />
          </div>
          <div className="min-w-0">
            <DialogTitle className="truncate text-xl leading-tight font-semibold tracking-tight">{title}</DialogTitle>
            <DialogDescription className={cn('text-muted-foreground mt-0.5 text-xs', !description && 'sr-only')}>{description ?? 'Form'}</DialogDescription>
          </div>
        </div>
        <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={SPRING_SOFT} className={cn('space-y-5 overflow-x-hidden overflow-y-auto px-4 py-4 lg:px-8 lg:py-6', bodyClassName ?? 'min-h-0 flex-1 lg:max-h-[min(66dvh,640px)]')}>
          {step.content}
        </motion.div>
        <div className="glass-bar border-[hsl(var(--glass-border-soft))] flex flex-wrap items-center justify-end gap-3 border-t px-6 py-4 lg:px-8">{footer}</div>
      </div>
    )
  }

  return (
    <div className="flex max-h-[calc(100dvh-1rem)] min-h-0 min-w-0 flex-col lg:max-h-none lg:min-h-[540px] lg:flex-row" dir={dir}>
      {/* Step rail */}
      <aside className="border-[hsl(var(--glass-border-soft))] flex shrink-0 flex-col gap-4 border-b p-3 lg:w-72 lg:border-b-0 lg:border-e lg:p-6">
        <div className="flex items-center gap-3 pe-8 lg:pe-0">
          <div className="from-primary grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br to-cyan-400 text-white shadow-[0_10px_24px_-10px_hsl(var(--primary)/0.9)]">
            <Icon className="size-5" />
          </div>
          <div className="min-w-0">
            <DialogTitle className="truncate text-lg leading-tight font-semibold tracking-tight">{title}</DialogTitle>
            <DialogDescription className={cn('text-muted-foreground mt-0.5 truncate text-xs', !description && 'sr-only')}>{description ?? 'Form'}</DialogDescription>
          </div>
        </div>

        <nav className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] lg:flex-col lg:overflow-visible lg:pb-0 [&::-webkit-scrollbar]:hidden" aria-label={typeof title === "string" ? title : undefined}>
          {visible.map((s, i) => {
            const active = i === safeIndex
            const error = hasError(s)
            const done = !active && !error && visited.has(s.id) && i < safeIndex
            const StepIcon = s.icon
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => goTo(i)}
                aria-current={active ? 'step' : undefined}
                className={cn('relative isolate flex shrink-0 items-center gap-3 rounded-2xl px-3 py-2.5 text-start text-sm font-medium transition-colors duration-200 lg:w-full', active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
              >
                {active && <motion.span layoutId={`flow-pill-${title}`} transition={SPRING} className="bg-primary/15 ring-primary/30 absolute inset-0 -z-10 rounded-2xl ring-1" />}
                <span
                  className={cn(
                    'grid size-8 shrink-0 place-items-center rounded-xl transition-colors duration-300',
                    error ? 'bg-destructive/20 text-destructive' : active ? 'bg-primary text-primary-foreground' : done ? 'bg-emerald-500/20 text-emerald-500' : 'bg-[hsl(var(--glass-border-soft))]',
                  )}
                >
                  {done ? <Check className="size-4" /> : <StepIcon className="size-4" />}
                </span>
                <span className="truncate">{s.title}</span>
                {error && <span className="status-error bg-destructive ms-auto size-2 shrink-0 rounded-full" />}
              </button>
            )
          })}
        </nav>
      </aside>

      {/* Focused step + action bar */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div ref={bodyRef} className={cn('relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4 lg:px-9 lg:py-8', bodyClassName ?? 'lg:max-h-[min(64dvh,600px)]')}>
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div
              key={step.id}
              custom={direction}
              variants={{
                enter: (d: number) => ({ opacity: 0, x: d * 36 * (dir === 'rtl' ? -1 : 1), filter: 'blur(4px)' }),
                center: { opacity: 1, x: 0, filter: 'blur(0px)', transition: { ...SPRING_SOFT, opacity: { duration: 0.25 } } },
                exit: (d: number) => ({ opacity: 0, x: d * -28 * (dir === 'rtl' ? -1 : 1), filter: 'blur(4px)', transition: { duration: 0.14 } }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
              className="space-y-6"
            >
              <div>
                <h3 className="text-xl font-semibold tracking-tight">{step.title}</h3>
                {step.hint && <p className="text-muted-foreground mt-1 text-sm">{step.hint}</p>}
              </div>
              {step.content}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="glass-bar border-[hsl(var(--glass-border-soft))] flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 lg:gap-3 lg:px-9 lg:py-4">
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" className="rounded-full" disabled={safeIndex === 0} onClick={() => goTo(safeIndex - 1)}>
              <Chevron className="size-4" />
              {t('back', { defaultValue: 'Back' })}
            </Button>
            {safeIndex < visible.length - 1 && (
              <Button type="button" variant="secondary" size="sm" className="rounded-full" onClick={() => goTo(safeIndex + 1)}>
                {t('next', { defaultValue: 'Next' })}
                <ChevronNext className="size-4" />
              </Button>
            )}
            <span className="text-muted-foreground ms-2 hidden text-xs tabular-nums sm:inline">
              {safeIndex + 1} / {visible.length}
            </span>
          </div>
          <div className="min-w-0">{footer}</div>
        </div>
      </section>
    </div>
  )
}
