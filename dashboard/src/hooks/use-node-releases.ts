import { errorMessage } from '@/features/maintenance/error-message'
import { useAdmin } from '@/hooks/use-admin'
import { fetcher } from '@/service/http'
import { queryClient } from '@/utils/query-client'
import { isOwner } from '@/utils/rbac'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'

interface ManagedNode {
  node_id: number
  server_id: number
  outdated: boolean
}

/** Nodes installed by this panel can be updated by it (over SSH); others are updated on their own server. */
export function useNodeReleases() {
  const { admin } = useAdmin()
  const { data } = useQuery({
    queryKey: ['/api/managed-nodes'],
    queryFn: () => fetcher<ManagedNode[]>('/api/managed-nodes'),
    enabled: isOwner(admin),
    staleTime: 60_000,
  })
  const find = (nodeId: number) => data?.find(node => node.node_id === nodeId)
  return {
    latestVersion: null as string | null,
    managed: find,
    isOutdated: (nodeId: number) => !!find(nodeId)?.outdated,
  }
}

interface Job {
  id: string
  status: 'running' | 'success' | 'failed'
  log: string[]
}

async function runUpdate(node: ManagedNode) {
  let job = await fetcher<Job>(`/api/servers/${node.server_id}/nodes/${node.node_id}/update`, { method: 'POST' })
  while (job.status === 'running') {
    await new Promise(resolve => setTimeout(resolve, 2000))
    job = await fetcher<Job>(`/api/server-jobs/${job.id}`)
  }
  await queryClient.invalidateQueries()
  if (job.status === 'failed') throw new Error(job.log.slice(-3).join('\n'))
}

/** Update one managed node and report progress in a toast. */
export function updateManagedNode(node: ManagedNode, messages: { loading: string; success: string }) {
  const work = runUpdate(node)
  toast.promise(work, { ...messages, error: errorMessage })
  return work.catch(() => undefined)
}
