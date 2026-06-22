/**
 * 墨枢 PlotPilot — 手稿索引 API
 */
import request from '../request'

const BASE = '/api/v1/plot/manuscript'

export const plotManuscriptApi = {
  list: (novelId: string, params?: any) => request.get(`${BASE}/index`, { novelId, ...params }),
  get: (id: string) => request.get(`${BASE}/index/${id}`),
  search: (novelId: string, query: string, filters?: any) =>
    request.post(`${BASE}/search`, { novelId, query, ...filters }),
  reindex: (novelId: string) => request.post(`${BASE}/reindex/${novelId}`),
  getEntityMentions: (novelId: string, entityType?: string, entityId?: string) => {
    let url = `${BASE}/entity/${novelId}/mentions`
    const params = new URLSearchParams()
    if (entityType) params.set('entityType', entityType)
    if (entityId) params.set('entityId', entityId)
    return request.get(`${url}?${params.toString()}`)
  },
  getHeatmap: (novelId: string, entityType?: string) => {
    let url = `${BASE}/heatmap/${novelId}`
    if (entityType) url += `?entityType=${entityType}`
    return request.get(url)
  },
}
