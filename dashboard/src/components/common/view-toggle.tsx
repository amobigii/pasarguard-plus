import { LayoutGrid, List } from 'lucide-react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import { useTranslation } from 'react-i18next'

export type ViewMode = 'grid' | 'list'

interface ViewToggleProps {
  value: ViewMode
  onChange: (value: ViewMode) => void
  className?: string
}

export default function ViewToggle({ value, onChange, className }: ViewToggleProps) {
  const { t } = useTranslation()
  const viewModeLabel = t('viewMode')
  const gridViewLabel = t('gridView')
  const listViewLabel = t('listView')

  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={next => {
        if (next) onChange(next as ViewMode)
      }}
      variant="default"
      size="sm"
      className={cn('glass-control inline-flex h-9 items-center rounded-full p-0.5', className)}
      aria-label={viewModeLabel}
    >
      <ToggleGroupItem
        value="grid"
        aria-label={gridViewLabel}
        title={gridViewLabel}
        className="text-muted-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground h-8 min-w-8 rounded-full border-0 px-2.5 shadow-none transition-colors duration-200 data-[state=on]:shadow-[0_6px_16px_-6px_hsl(var(--primary)/0.8)]"
      >
        <LayoutGrid className="h-4 w-4" />
      </ToggleGroupItem>
      <ToggleGroupItem
        value="list"
        aria-label={listViewLabel}
        title={listViewLabel}
        className="text-muted-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground h-8 min-w-8 rounded-full border-0 px-2.5 shadow-none transition-colors duration-200 data-[state=on]:shadow-[0_6px_16px_-6px_hsl(var(--primary)/0.8)]"
      >
        <List className="h-4 w-4" />
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
