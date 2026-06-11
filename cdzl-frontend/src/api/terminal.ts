/**
 * SSH 终端模块 API
 * 对接 cdzl-metrics 服务的 /api/hosts、/api/ssh-keys、/ws/ssh
 */
import axios from 'axios'
import { useAuthStore } from '@/stores/auth'

const metricsBase = import.meta.env.VITE_METRICS_API_URL || '/metrics-api'

const metricsRequest = axios.create({
  baseURL: metricsBase,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
})

metricsRequest.interceptors.request.use((config) => {
  try {
    const authStore = useAuthStore()
    if (authStore.token) {
      config.headers.Authorization = `Bearer ${authStore.token}`
    }
  } catch { /* ignore */ }
  return config
})

// ========== Host API ==========

export interface SshHost {
  id: string
  name: string
  hostname: string
  port: number
  username: string
  group_name: string
  tags: string[]
  is_favorite: boolean
  key_id?: string
  auth_type: string
  password?: string
  created_by?: string
  created_at: string
  updated_at: string
}

export interface HostCreateDto {
  name: string
  hostname: string
  port?: number
  username: string
  group_name?: string
  tags?: string[]
  is_favorite?: boolean
  key_id?: string
  auth_type?: string
  password?: string
}

export type HostUpdateDto = Partial<HostCreateDto>

export const getHosts = (params?: { group?: string; search?: string }) =>
  metricsRequest.get<{ data: SshHost[]; total: number }>('/api/hosts', { params }).then(r => r.data)

export const createHost = (data: HostCreateDto) =>
  metricsRequest.post<{ data: SshHost }>('/api/hosts', data).then(r => r.data.data)

export const updateHost = (id: string, data: HostUpdateDto) =>
  metricsRequest.put<{ data: SshHost }>(`/api/hosts/${id}`, data).then(r => r.data.data)

export const deleteHost = (id: string) =>
  metricsRequest.delete(`/api/hosts/${id}`)

export const testHost = (id: string) =>
  metricsRequest.post<{ status: string; message: string }>(`/api/hosts/${id}/test`).then(r => r.data)

// ========== Key API ==========

export interface SshKey {
  id: string
  name: string
  type: string
  public_key: string
  fingerprint?: string
  created_at: string
}

export interface KeyCreateDto {
  name: string
  type: string
  public_key: string
  private_key_encrypted?: string
  fingerprint?: string
}

export const getKeys = () =>
  metricsRequest.get<{ data: SshKey[]; total: number }>('/api/ssh-keys').then(r => r.data)

export const createKey = (data: KeyCreateDto) =>
  metricsRequest.post<{ data: SshKey }>('/api/ssh-keys', data).then(r => r.data.data)

export const deleteKey = (id: string) =>
  metricsRequest.delete(`/api/ssh-keys/${id}`)

export const generateKey = (name?: string) =>
  metricsRequest.post<{ data: SshKey }>('/api/ssh-keys/generate', null, { params: { name } }).then(r => r.data.data)

// ========== WebSocket SSH ==========

export function buildSshWsUrl(hostId: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  // WebSocket goes through metrics service
  const host = window.location.host
  const token = (() => {
    try {
      return useAuthStore().token
    } catch {
      return localStorage.getItem('token')
    }
  })()
  return `${protocol}//${host}/metrics-api/ws/ssh?hostId=${hostId}&token=${token}`
}
