import { FormFlow } from '@/components/ds/form-flow'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Button } from '@/components/ui/button'
import { LoaderButton } from '@/components/ui/loader-button'
import useDirDetection from '@/hooks/use-dir-detection'
import { UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Hash, Search, SlidersHorizontal } from 'lucide-react'
import { APIKeyStatus } from '@/service/api'
import { Input } from '@/components/ui/input'
import type { ApiKeyAdvanceSearchFormValue } from '@/features/api-keys/forms/api-key-advance-search-form'

interface ApiKeyAdvanceSearchModalProps {
  isDialogOpen: boolean
  onOpenChange: (open: boolean) => void
  form: UseFormReturn<ApiKeyAdvanceSearchFormValue>
  onSubmit: (values: ApiKeyAdvanceSearchFormValue) => void
}

const statusOptions = [
  { value: APIKeyStatus.active, label: 'status.active' },
  { value: APIKeyStatus.disabled, label: 'status.disabled' },
] as const

export default function ApiKeyAdvanceSearchModal({ isDialogOpen, onOpenChange, form, onSubmit }: ApiKeyAdvanceSearchModalProps) {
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
              <div className="grid grid-cols-1 gap-5 py-1">
                <FormField
                  control={form.control}
                  name="key_id"
                  render={({ field }) => (
                    <FormItem className="w-full space-y-2">
                      <FormLabel className="flex items-center gap-2">
                        <Hash className="h-3 w-3" />
                        {t('apiKeys.keyId')}
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          placeholder={t('apiKeys.keyId')}
                          {...field}
                          value={field.value || ''}
                          onChange={e => field.onChange(e.target.value ? parseInt(e.target.value) : undefined)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <FormItem className="w-full space-y-2">
                      <FormLabel>{t('advanceSearch.byStatus')}</FormLabel>
                      <Select
                        value={field.value?.[0] || '__all'}
                        onValueChange={(value: APIKeyStatus | '__all') => {
                          field.onChange(value === '__all' ? [] : [value])
                        }}
                      >
                        <FormControl>
                          <SelectTrigger dir={dir} className="w-full">
                            <SelectValue placeholder={t('hostsDialog.selectStatus', { defaultValue: 'Select status' })} />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent dir={dir}>
                          <SelectItem value="__all">{t('allStatuses', { defaultValue: 'All statuses' })}</SelectItem>
                          {statusOptions.map(option => (
                            <SelectItem key={option.value} value={option.value}>
                              {t(option.label)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>) },
              ]}
              footer={<>
<DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('cancel')}
              </Button>
              <LoaderButton type="submit">
                {t('apply')}
              </LoaderButton>
            </DialogFooter>
              </>}
            />
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
