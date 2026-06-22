/**
 * 墨枢 PlotPilot — 道具管理 API
 */
import request from '../request'

const BASE = '/api/v1/plot/props'

export const plotPropsApi = {
  list: (novelId: string) => request.get(`${BASE}?novelId=${novelId}`),
  get: (id: string) => request.get(`${BASE}/${id}`),
  create: (data: any) => request.post(BASE, data),
  update: (id: string, data: any) => request.put(`${BASE}/${id}`, data),
  delete: (id: string) => request.delete(`${BASE}/${id}`),
  addEvent: (propId: string, data: any) => request.post(`${BASE}/${propId}/events`, data),
  listEvents: (propId: string) => request.get(`${BASE}/${propId}/events`),
  getTimeline: (propId: string) => request.get(`${BASE}/${propId}/timeline`),
}
