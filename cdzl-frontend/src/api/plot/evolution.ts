/**
 * 墨枢 PlotPilot — 世界线演化 API
 */
import request from '../request'

const BASE = '/api/v1/plot/evolutions'

export const plotEvolutionsApi = {
  list: (novelId: string) => request.get(`${BASE}?novelId=${novelId}`),
  get: (id: string) => request.get(`${BASE}/${id}`),
  create: (data: any) => request.post(BASE, data),
  update: (id: string, data: any) => request.put(`${BASE}/${id}`, data),
  delete: (id: string) => request.delete(`${BASE}/${id}`),
  forkBranch: (id: string, data: any) => request.post(`${BASE}/${id}/branch`, data),
  activateBranch: (id: string) => request.post(`${BASE}/${id}/activate`),
  addNode: (evolutionId: string, data: any) => request.post(`${BASE}/${evolutionId}/nodes`, data),
  listNodes: (evolutionId: string) => request.get(`${BASE}/${evolutionId}/nodes`),
  getTree: (evolutionId: string) => request.get(`${BASE}/${evolutionId}/tree`),
}
