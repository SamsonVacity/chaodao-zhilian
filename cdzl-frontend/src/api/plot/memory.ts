/**
 * 墨枢 PlotPilot — 长期记忆 API
 */
import request from '../request'

const BASE = '/api/v1/plot/memories'

export const plotMemoriesApi = {
  list: (novelId: string, params?: any) => request.get(BASE, { novelId, ...params }),
  get: (id: string) => request.get(`${BASE}/${id}`),
  create: (data: any) => request.post(BASE, data),
  update: (id: string, data: any) => request.patch(`${BASE}/${id}`, data),
  delete: (id: string) => request.delete(`${BASE}/${id}`),
  search: (novelId: string, query: string, filters?: any) =>
    request.post(`${BASE}/search`, { novelId, query, ...filters }),
  recall: (novelId: string, context: any) =>
    request.post(`${BASE}/recall`, { novelId, context }),
  getCharacterMemories: (novelId: string, characterId: string) =>
    request.get(`${BASE}/character/${novelId}/${characterId}`),
}
