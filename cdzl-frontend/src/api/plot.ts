/**
 * 墨枢 PlotPilot API 封装
 * 
 * 复用超导智联现有的 axios 实例，自动带 Bearer Token
 */
import request from './request'

export const plotNovelsApi = {
  list: () => request.get('/api/v1/plot/novels'),
  get: (id: string) => request.get(`/api/v1/plot/novels/${id}`),
  create: (data: any) => request.post('/api/v1/plot/novels', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/novels/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/novels/${id}`),
}

export const plotChaptersApi = {
  list: (novelId: string) => request.get(`/api/v1/plot/novels/${novelId}/chapters`),
  get: (novelId: string, id: string) => request.get(`/api/v1/plot/novels/${novelId}/chapters/${id}`),
  create: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/chapters`, data),
  update: (novelId: string, id: string, data: any) => request.patch(`/api/v1/plot/novels/${novelId}/chapters/${id}`, data),
  delete: (novelId: string, id: string) => request.delete(`/api/v1/plot/novels/${novelId}/chapters/${id}`),
}
