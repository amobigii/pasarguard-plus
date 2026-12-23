import { FormFlow } from '@/components/ds/form-flow'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Button } from '@/components/ui/button'
import { LoaderButton } from '@/components/ui/loader-button'
import useDirDetection from '@/hooks/use-dir-detection'
import { UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { NodeStatus } from '@/service/api'
import { Checkbox } from '@/components/ui/checkbox'
import CoresSelector from '@/components/common/cores-selector'
import type { NodeAdvanceSearchFormValue } from '@/features/nodes/forms/node-advance-search-form'

interface NodeAdvanceSearchModalProps {
  isDialogOpen: boolean
  onOpenChange: (open: boolean) => void
  form: UseFormReturn<NodeAdvanceSearchFormValue>
  onSubmit: (values: NodeAdvanceSearchFormValue) => void
}

const statusOptions = [
  { value: NodeStatus.connected, label: 'nodeModal.status.connected' },
  { value: NodeStatus.disabled, label: 'nodeModal.status.disabled' },
  { value: NodeStatus.error, label: 'nodeModal.status.error' },
  { value: NodeStatus.limited, label: 'status.limited' },
  { value: NodeStatus.connecting, label: 'nodeModal.status.connecting' },
] as const

export default function NodeAdvanceSearchModal({ isDialogOpen, onOpenChange, form, onSubmit }: NodeAdvanceSearchModalProps) {
  const dir = useDirDetection()
  const { t } = useTranslation()

  return (
    <Dialog open={isDialogOpen} onOpenChange={onOpenChange}>
      <DialogContent className="h-auto max-w-xl gap-0 overflow-hidden p-0" onOpenAutoFocus={e => e.preventDefault()}>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <FormFlow
              form={form}
              icon={Search}
              title={t('advanceSearch.title')}
              steps={[
                { id: 'main', title: t('advanceSearch.title'), icon: SlidersHorizontal, content: (<div className="space-y-6">
              <div className="flex w-full flex-1 flex-col items-start gap-4 pb-4">
                <FormField
                  control={form.control}
                  name="status"
                  render={({ field }) => {
                    return (
                      <FormItem className="w-full flex-1">
                        <FormLabel>{t('advanceSearch.byStatus')}</FormLabel>
                        <FormControl>
                          <>
                            {/* Display selected statuses as badges */}
                            {field.value && field.value.length > 0 && (
                              <div className="mb-2 flex flex-wrap gap-2">
                                {field.value.map(status => {
                                  const option = statusOptions.find(opt => opt.value === status)
                                  if (!option) return null
                                  return (
                                    <Badge key={status} variant="secondary" className="flex items-center gap-1">
                                      {t(option.label)}
                                      <X
                                        className="h-3 w-3 cursor-pointer"
                                        onClick={() => {
                                          field.onChange(field.value?.filter(s => s !== status))
                                        }}
                                      />
                                    </Badge>
                                  )
                                })}
                              </div>
                            )}

                            {/* Status selector with checkboxes */}
                            <Select
                              value=""
                              onValueChange={(value: NodeStatus) => {
                                if (!value) return
                                const currentValue = field.value || []
                                if (!currentValue.includes(value)) {
                                  field.onChange([...currentValue, value])
                                }
                              }}
                            >
                              <SelectTrigger dir={dir} className="w-full gap-2 py-2">
                                <SelectValue placeholder={t('hostsDialog.selectStatus')} />
                              </SelectTrigger>
                              <SelectContent dir={dir} className="bg-background">
                                {statusOptions.map(option => (
                                  <SelectItem
                                    key={option.value}
                                    value={option.value}
                                    className="focus:bg-accent flex cursor-pointer items-center gap-2 px-4 py-2"
                                    disabled={field.value?.includes(option.value)}
                                  >
                                    <div className="flex w-full items-center gap-3">
                                      <Checkbox checked={field.value?.includes(option.value)} className="h-4 w-4" />
                                      <span className="text-sm font-normal">{t(option.label)}</span>
                                    </div>
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>

                            {/* Clear all button */}
                            {field.value && field.value.length > 0 && (
                              <Button type="button" variant="outline" size="sm" onClick={() => field.onChange([])} className="mt-2 w-full">
                                {t('hostsDialog.clearAllStatuses')}
                              </Button>
                            )}
                          </>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )
                  }}
                />

                <FormField
                  control={form.control}
                  name="core_id"
                  render={({ field }) => {
                    return (
                      <FormItem className="w-full flex-1">
                        <FormLabel>{t('advanceSearch.byCore', { defaultValue: 'Core' })}</FormLabel>
                        <FormControl>
                          <CoresSelector control={form.control} name="core_id" onCoreChange={field.onChange} placeholder={t('advanceSearch.searchCore', { defaultValue: 'Search cores...' })} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )
                  }}
                />
              </div>
            </div>) },
              ]}
              footer={<>
<div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('cancel')}
              </Button>
              <LoaderButton type="submit">{t('apply')}</LoaderButton>
            </div>
              </>}
            />
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
