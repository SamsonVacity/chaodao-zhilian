/**
 * PlotPilot（墨枢）API 层
 * 
 * baseURL: /plotpilot（通过 nginx 代理到 18005）
 * 认证: 使用超导智联 JWT token
 */
import axios, { type AxiosInstance } from 'axios'

const BASE_URL = '/plotpilot'

const api: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 120000,  // AI 生成可能较慢
  headers: { 'Content-Type': 'application/json' },
})

// 请求拦截器：自动附加 JWT token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token') || sessionStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// 响应拦截器：统一错误处理
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Token 过期，跳转登录
      localStorage.removeItem('token')
      sessionStorage.removeItem('token')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

export default api

// ── Novel APIs ──
export interface NovelPreview {
  id: string
  slug: string
  title: string
  author: string
  target_chapters: number
  current_chapter_in_act: number
  autopilot_status: string
  current_stage: string
  created_at: string
  updated_at: string
}

export const novelApi = {
  list: () => api.get<NovelPreview[]>('/novels'),
  get: (slug: string) => api.get(`/novels/${slug}`),
  create: (data: { title: string; author?: string; premise?: string }) =>
    api.post('/novels', data),
  update: (id: string, data: Record<string, any>) => api.put(`/novels/${id}`, data),
  delete: (id: string) => api.delete(`/novels/${id}`),
}

// ── Chapter APIs ──
export const chapterApi = {
  list: (novelId: string) => api.get(`/novels/${novelId}/chapters`),
  get: (novelId: string, chapterId: string) => api.get(`/novels/${novelId}/chapters/${chapterId}`),
  generate: (novelId: string, data?: Record<string, any>) =>
    api.post(`/novels/${novelId}/chapters/generate`, data),
  update: (novelId: string, chapterId: string, data: Record<string, any>) =>
    api.put(`/novels/${novelId}/chapters/${chapterId}`, data),
}

// ── Cast APIs ──
export const castApi = {
  list: (novelId: string) => api.get(`/novels/${novelId}/cast`),
  create: (novelId: string, data: Record<string, any>) =>
    api.post(`/novels/${novelId}/cast`, data),
  update: (novelId: string, charId: string, data: Record<string, any>) =>
    api.put(`/novels/${novelId}/cast/${charId}`, data),
  delete: (novelId: string, charId: string) =>
    api.delete(`/novels/${novelId}/cast/${charId}`),
}

// ── Workbench APIs ──
export const workbenchApi = {
  get: (novelId: string) => api.get(`/novels/${novelId}/workbench`),
  updateOutline: (novelId: string, data: Record<string, any>) =>
    api.put(`/novels/${novelId}/outline`, data),
}

// ── Graph APIs ──
export const graphApi = {
  characterGraph: (novelId: string) => api.get(`/novels/${novelId}/characters/graph`),
  locationGraph: (novelId: string) => api.get(`/novels/${novelId}/locations/graph`),
}

// ── Health Check ──
export const healthCheck = () => api.get('/health')
