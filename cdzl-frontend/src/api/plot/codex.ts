/**
 * 墨枢 PlotPilot — 叙事法典 API
 */
import request from '../request'

const BASE = '/api/v1/plot/codex'

export const plotCodexApi = {
  list: (novelId: string, params?: any) => request.get(`${BASE}/entries`, { novelId, ...params }),
  get: (id: string) => request.get(`${BASE}/entries/${id}`),
  create: (data: any) => request.post(`${BASE}/entries`, data),
  update: (id: string, data: any) => request.patch(`${BASE}/entries/${id}`, data),
  delete: (id: string) => request.delete(`${BASE}/entries/${id}`),
  search: (novelId: string, query: string, filters?: any) =>
    request.post(`${BASE}/search`, { novelId, query, ...filters }),
  getCategories: (novelId: string) =>
    request.get(`${BASE}/categories?novelId=${novelId}`),
}
