/**
 * SSH 终端模块 API
 * 对接 cdzl-metrics 服务的 /api/hosts、/api/ssh-keys、/api/sftp、/ws/ssh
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

export const getHostsStatus = () =>
  metricsRequest.get<{ data: Record<string, { online: boolean; hostname: string }> }>('/api/hosts/status').then(r => r.data)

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

export const generateKey = (name?: string, keyType?: string) =>
  metricsRequest.post<{ data: SshKey }>('/api/ssh-keys/generate', null, {
    params: { name, key_type: keyType }
  }).then(r => r.data.data)

// ========== WebSocket SSH ==========

export function buildSshWsUrl(hostId: string, sessionId?: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const host = window.location.host
  const token = getAuthToken()
  let url = `${protocol}//${host}/ws/ssh?hostId=${hostId}`
  if (token) {
    url += `&token=${token}`
  }
  if (sessionId) {
    url += `&sessionId=${sessionId}`
  }
  return url
}

export function getAuthToken(): string | null {
  try {
    return useAuthStore().token
  } catch {
    return localStorage.getItem('token')
  }
}

// ========== SFTP API ==========

export interface SftpEntry {
  name: string
  size: number
  mode: number
  mode_str: string
  size_str: string
  mtime: string | null
  is_dir: boolean
  is_link: boolean
}

export const sftpList = (hostId: string, path: string = '/') =>
  metricsRequest.get<{ data: SftpEntry[]; path: string }>(`/api/sftp/${hostId}/list`, { params: { path } }).then(r => r.data)

export const sftpUpload = (hostId: string, dirPath: string, file: File) => {
  const formData = new FormData()
  formData.append('path', dirPath)
  formData.append('file', file)
  return metricsRequest.post(`/api/sftp/${hostId}/upload`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }).then(r => r.data)
}

export const sftpDownloadUrl = (hostId: string, path: string) => {
  const base = metricsBase
  return `${base}/api/sftp/${hostId}/download?path=${encodeURIComponent(path)}`
}

export const sftpDelete = (hostId: string, path: string) =>
  metricsRequest.delete(`/api/sftp/${hostId}/delete`, { params: { path } }).then(r => r.data)

export const sftpRename = (hostId: string, oldPath: string, newPath: string) =>
  metricsRequest.put(`/api/sftp/${hostId}/rename`, { old_path: oldPath, new_path: newPath }).then(r => r.data)

export const sftpChmod = (hostId: string, path: string, mode: number) =>
  metricsRequest.put(`/api/sftp/${hostId}/chmod`, { path, mode }).then(r => r.data)

export const sftpMkdir = (hostId: string, path: string, mode: number = 0o755) =>
  metricsRequest.post(`/api/sftp/${hostId}/mkdir`, { path, mode }).then(r => r.data)

export interface SftpReadResult {
  content?: string
  size?: number
  encoding?: string
  error?: 'file_too_large' | 'binary_file' | 'decode_error'
  category?: 'text' | 'image' | 'pdf' | 'video' | 'audio' | 'binary'
  mime_type?: string
}

export const sftpRead = (hostId: string, path: string) =>
  metricsRequest.get<SftpReadResult>(`/api/sftp/${hostId}/read`, { params: { path } }).then(r => r.data)

export const sftpWrite = (hostId: string, path: string, content: string) =>
  metricsRequest.put(`/api/sftp/${hostId}/write`, { path, content }).then(r => r.data)

// ========== Audit Log API ==========

export interface AuditLog {
  id: string
  host_id: string | null
  action: string
  target: string | null
  detail: string | null
  created_at: string
}

export const getAuditLogs = (params?: { host_id?: string; limit?: number }) =>
  metricsRequest.get<{ data: AuditLog[]; total: number }>('/api/audit-logs', { params }).then(r => r.data)
