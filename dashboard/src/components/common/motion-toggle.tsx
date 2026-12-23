import { Button } from '@/components/ui/button'
import { setMotionPreference, useMotionEnabled } from '@/lib/motion'
import { Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export function MotionToggle() {
  const { t } = useTranslation()
  const enabled = useMotionEnabled()
  const label = t('motion.toggle', { defaultValue: 'Animations' })

  return (
    <Button variant="outline" size="icon" className="h-8 w-8" aria-pressed={enabled} title={label} onClick={() => setMotionPreference(enabled ? 'off' : 'on')}>
      <Sparkles className={enabled ? 'text-primary h-4 w-4 transition-colors' : 'text-muted-foreground h-4 w-4 opacity-60 transition-colors'} />
      <span className="sr-only">{label}</span>
    </Button>
  )
}
