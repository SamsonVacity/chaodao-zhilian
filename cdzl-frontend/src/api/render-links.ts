/** Public receipt fields only. Never take an upstream URL or server directory from a record. */
export interface RenderRecord {
  projectId: string
  episode: string
  taskId: string
  name: string
}

export interface RenderCatalog {
  items: RenderRecord[]
  unavailable: number
  templateStatus?: 'disabled' | 'missing' | 'incompatible' | 'unavailable' | 'compatible'
  jobs?: Array<{ taskId: string; state: 'unconfirmed' | 'acknowledged' }>
  unreadableJobs?: number
}

export function renderVideoUrl(record: RenderRecord, download = false): string {
  const { projectId, episode, taskId, name } = record
  if (![projectId, episode, taskId, name].every(value => typeof value === 'string' && value.trim())) {
    throw new TypeError('Incomplete render record')
  }
  const query = new URLSearchParams({ projectId, ep: episode, taskId, name })
  if (download) query.set('download', '1')
  return `/api/v1/drama/renders/video?${query}`
}
