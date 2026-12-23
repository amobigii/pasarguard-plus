import { cn } from '@/lib/utils'
import * as CollapsiblePrimitive from '@radix-ui/react-collapsible'
import * as React from 'react'

const Collapsible = CollapsiblePrimitive.Root

const CollapsibleTrigger = CollapsiblePrimitive.CollapsibleTrigger

const CollapsibleContent = ({ className, ...props }: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleContent>) => (
  <CollapsiblePrimitive.CollapsibleContent className={cn('overflow-hidden data-[state=closed]:animate-[collapsible-up_0.25s_ease-in] data-[state=open]:animate-[collapsible-down_0.35s_cubic-bezier(0.22,1,0.36,1)]', className)} {...props} />
)

export { Collapsible, CollapsibleTrigger, CollapsibleContent }
