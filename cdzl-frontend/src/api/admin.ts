/**
 * 管理后台专用 API
 * 对接后端 admin-backend（端口 3100）的 /admin/* 接口
 * 包含：角色管理、服务管理、操作审计、用户管理、权限管理
 *
 * 通过 /admin-api 代理到后端，路径格式：/admin-api/admin/...
 */
import axios from 'axios'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { getFriendlyMessage } from './error-messages'

// Admin API 通过 /admin-api 代理到 admin-backend（端口 3100）
// In dev, proxied via /admin-api → localhost:3100/api/v1
const adminRequest = axios.create({
  baseURL: '/admin-api/api/v1',
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
})

// 401 自动刷新状态
let isRefreshing = false
let refreshQueue: Array<() => void> = []

const processQueue = () => {
  refreshQueue.forEach(cb => cb())
  refreshQueue = []
}

// 请求拦截器 - 通过 authStore 读取 token（logout 后不会残留旧 token）
adminRequest.interceptors.request.use((config) => {
  try {
    const authStore = useAuthStore()
    const token = authStore.token
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
  } catch {
    const token = localStorage.getItem('token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
  }
  return config
})

// 响应拦截器 - 401 自动 refreshToken 刷新 + 解包 TransformInterceptor
adminRequest.interceptors.response.use(
  (response) => {
    const body = response.data
    // 后端 TransformInterceptor 包装：{ code, message, data, timestamp }
    // 解包出实际数据
    if (body && typeof body === 'object' && 'code' in body && 'data' in body && 'timestamp' in body) {
      return body.data
    }
    return body
  },
  async (error) => {
    const originalRequest = error.config
    const isLoginRequest = originalRequest?.url?.includes('/auth/login')

    // 401 且非登录请求 → 尝试刷新 token
    if (error.response?.status === 401 && !isLoginRequest && !originalRequest?._retry) {
      // 已经在刷新中，排队等待
      if (isRefreshing) {
        return new Promise(resolve => {
          refreshQueue.push(() => {
            resolve(adminRequest(originalRequest))
          })
        })
      }

      originalRequest._retry = true
      isRefreshing = true

      try {
        const refreshToken = localStorage.getItem('refreshToken')
        if (!refreshToken) throw new Error('no refresh token')

        // 【2026-11-29 修复】原路径写成 /admin-api/admin/auth/refresh（少了 api/v1），实测 404；
        // 且后端返回 { code, message, data:{ accessToken, refreshToken } }，原代码直接从 res.data 取值拿不到。
        const res = await axios.post('/admin-api/api/v1/auth/refresh', { refreshToken })
        const payload = res.data?.data ?? res.data
        const { accessToken, refreshToken: newRefreshToken } = payload || {}
        if (!accessToken) throw new Error('refresh failed')

        localStorage.setItem('token', accessToken)
        if (newRefreshToken) localStorage.setItem('refreshToken', newRefreshToken)

        try {
          const authStore = useAuthStore()
          authStore.token = accessToken
          // 【补】刷新接口会轮换 refreshToken，store 里也要同步。
          // 漏掉的话 request.ts 下次刷新优先用 store 里的旧值
          // （authStore.refreshToken || localStorage），旧值已被轮换作废
          // → 刷新失败 → 用户被误登出。
          if (newRefreshToken) authStore.refreshToken = newRefreshToken
        } catch { /* Pinia 未初始化 */ }

        processQueue()
        originalRequest.headers.Authorization = `Bearer ${accessToken}`
        return adminRequest(originalRequest)
      } catch (refreshError) {
        processQueue()
        // 刷新失败，清除登录态
        try {
          const authStore = useAuthStore()
          authStore.logout()
        } catch {
          localStorage.removeItem('token')
          localStorage.removeItem('refreshToken')
          localStorage.removeItem('user')
        }
        ElMessage.error('登录已过期，请重新登录')
        setTimeout(() => {
          import('@/router').then(({ default: router }) => router.push('/login'))
        }, 500)
        return Promise.reject(refreshError)
      } finally {
        isRefreshing = false
      }
    }

    // 非 401 或登录请求的 401
    // silentError 标记的请求不弹 toast（如 fetchProfile 静默降级）
    if (!originalRequest?.silentError) {
      const message = getFriendlyMessage(error)
      ElMessage.error(message)
    }
    return Promise.reject(error)
  }
)

export default adminRequest

// 便捷方法
export const get = <T>(url: string, params?: any) => adminRequest.get<T>(url, { params }) as Promise<T>
export const post = <T>(url: string, data?: any) => adminRequest.post<T>(url, data) as Promise<T>
export const put = <T>(url: string, data?: any) => adminRequest.put<T>(url, data) as Promise<T>
export const patch = <T>(url: string, data?: any) => adminRequest.patch<T>(url, data) as Promise<T>
export const del = <T>(url: string) => adminRequest.delete<T>(url) as Promise<T>

// === 角色管理 ===

export interface Role {
  id: string
  name: string
  displayName: string
  description?: string
  permissions: string[]
  sortOrder: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface CreateRoleDto {
  name: string
  displayName: string
  description?: string
  permissions?: string[]
  sortOrder?: number
  isActive?: boolean
}

export interface UpdateRoleDto {
  displayName?: string
  description?: string
  permissions?: string[]
  sortOrder?: number
  isActive?: boolean
}

export const getRoles = () => get<Role[]>('/admin/roles')
export const getRole = (id: string) => get<Role>(`/admin/roles/${id}`)
export const createRole = (data: CreateRoleDto) => post<Role>('/admin/roles', data)
export const updateRole = (id: string, data: UpdateRoleDto) => put<Role>(`/admin/roles/${id}`, data)
export const deleteRole = (id: string) => del(`/admin/roles/${id}`)

// === 服务管理 ===

export interface AdminService {
  id: string
  name: string
  displayName?: string
  description?: string
  url: string
  internalEndpoint?: string
  status: string
  healthCheckUrl?: string
  iconUrl?: string
  sortOrder: number
  showOnStar?: boolean
  starColor?: string
  starColor2?: string
  starIcon?: string
  starSubtitle?: string
  lastHealthCheck?: string
  createdAt: string
  updatedAt: string
}

export interface CreateServiceDto {
  name: string
  displayName?: string
  description?: string
  url: string
  internalEndpoint?: string
  healthCheckUrl?: string
  iconUrl?: string
  sortOrder?: number
  showOnStar?: boolean
  starColor?: string
  starColor2?: string
  starIcon?: string
  starSubtitle?: string
}

export interface UpdateServiceDto {
  displayName?: string
  description?: string
  url?: string
  internalEndpoint?: string
  healthCheckUrl?: string
  iconUrl?: string
  sortOrder?: number
  showOnStar?: boolean
  starColor?: string
  starColor2?: string
  starIcon?: string
  starSubtitle?: string
}

export const getAdminServices = () => get<AdminService[]>('/admin/services')
export const getAdminService = (id: string) => get<AdminService>(`/admin/services/${id}`)
export const createService = (data: CreateServiceDto) => post<AdminService>('/admin/services', data)
export const updateService = (id: string, data: UpdateServiceDto) => put<AdminService>(`/admin/services/${id}`, data)
export const updateServiceStatus = (id: string, status: string) => patch(`/admin/services/${id}/status`, { status })
export const deleteService = (id: string) => del(`/admin/services/${id}`)
export const getStarfieldServices = () => get<AdminService[]>('/admin/services/starfield/visible')

// === 操作审计 ===

export interface AuditLog {
  id: string
  userId?: string
  user?: {
    id: string
    username: string
    nickname?: string
    avatar?: string
  }
  /** 操作人名称快照（用户被删后仍可追溯） */
  operatorName?: string
  operatorRole?: string
  action: string
  /** 后端补的中文动作名 */
  actionLabel?: string
  resource: string
  resourceLabel?: string
  resourceId?: string
  /** 操作对象可读名称 */
  targetName?: string
  details?: any
  /** 变更前快照 */
  before?: any
  /** 变更后快照 */
  after?: any
  /** success / failure */
  status?: string
  /** low / medium / high / critical */
  severity?: string
  method?: string
  path?: string
  statusCode?: number
  durationMs?: number
  errorMessage?: string
  requestId?: string
  ip?: string
  userAgent?: string
  source?: string
  seq?: string
  integrityHash?: string
  createdAt: string
  /** 详情接口返回：同一次请求的其他记录 */
  related?: AuditLog[]
}

export interface QueryAuditParams {
  page?: number
  limit?: number
  userId?: string
  action?: string
  resource?: string
  resourceId?: string
  startDate?: string
  endDate?: string
  source?: string
  status?: string
  severity?: string
  method?: string
  ip?: string
  requestId?: string
  keyword?: string
  sortBy?: string
  sortOrder?: string
}

export interface PaginatedAuditResponse {
  data: AuditLog[]
  total: number
  page: number
  limit: number
}

export interface AuditFilterOption {
  value: string
  label: string
  count?: number
}

export interface AuditFilters {
  actions: AuditFilterOption[]
  resources: AuditFilterOption[]
  statuses: AuditFilterOption[]
  severities: AuditFilterOption[]
}

export interface AuditStats {
  total: number
  failureTotal: number
  highRiskTotal: number
  successRate: number
  today: { total: number; failure: number; operators: number }
  byAction: { action: string; label?: string; count: number }[]
  byResource: { resource: string; label?: string; count: number }[]
  bySource: { source: string; count: number }[]
  byStatus: { status: string; count: number }[]
  bySeverity: { severity: string; count: number }[]
  byUser: { username: string; count: number }[]
  byIp: { ip: string; count: number }[]
  byDate: { date: string; count: number; failCount?: number }[]
  byHour: { hour: number; count: number }[]
}

export const getAuditLogs = (params?: QueryAuditParams) => get<PaginatedAuditResponse>('/admin/audit', params)
export const getAuditStats = (params?: { startDate?: string; endDate?: string }) => get<AuditStats>('/admin/audit/stats', params)
export const getAuditFilters = (params?: { startDate?: string; endDate?: string }) => get<AuditFilters>('/admin/audit/filters', params)
export const getAuditDetail = (id: string) => get<AuditLog>(`/admin/audit/${id}`)

/** 下载审计日志 CSV（走 blob，避免拦截器解包破坏文件流） */
export const exportAuditLogs = async (params?: QueryAuditParams) => {
  const res: any = await adminRequest.get('/admin/audit/export', {
    params,
    responseType: 'blob',
    timeout: 60000,
  })
  const blob = res instanceof Blob ? res : new Blob([res])
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
  a.download = `audit-log-${stamp}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

/** 校验审计日志链完整性 */
export const verifyAuditIntegrity = () =>
  get<{ supported: boolean; checked: number; valid: boolean; broken: any[] }>('/admin/audit/integrity')

// === 用户管理 (Admin) ===

export interface AdminUser {
  id: string
  username: string
  email: string
  nickname?: string
  avatar?: string
  role: string
  isActive: boolean
  lastLoginAt?: string
  createdAt: string
  updatedAt: string
}

export interface QueryAdminUsersParams {
  page?: number
  limit?: number
  role?: string
  isActive?: boolean
  search?: string
}

export interface PaginatedUsersResponse {
  data: AdminUser[]
  total: number
  page: number
  limit: number
}

export const getAdminUsers = (params?: QueryAdminUsersParams) => get<PaginatedUsersResponse>('/admin/users', params)
export const getAdminUser = (id: string) => get<AdminUser>(`/admin/users/${id}`)
export const updateAdminUser = (id: string, data: Partial<AdminUser>) => put<AdminUser>(`/admin/users/${id}`, data)
export const updateAdminUserRole = (id: string, role: string) => patch(`/admin/users/${id}/role`, { role })
export const updateAdminUserStatus = (id: string, isActive: boolean) => patch(`/admin/users/${id}/status`, { isActive })
export const deleteAdminUser = (id: string) => del(`/admin/users/${id}`)

// === 权限管理 (Admin) ===

export interface AdminPermission {
  id: string
  userId: string
  serviceId: string
  level: string
  grantedBy?: string
  createdAt: string
  updatedAt: string
}

export const getAdminPermissions = (params?: { page?: number; limit?: number; userId?: string; serviceId?: string }) => get<{ data: AdminPermission[]; total: number; page: number; limit: number }>('/admin/permissions', params)
export const upsertAdminPermission = (userId: string, serviceId: string, level: string, grantedBy?: string) => post<AdminPermission>('/admin/permissions', { userId, serviceId, level, grantedBy })
export const batchUpsertAdminPermissions = (items: { userId: string; serviceId: string; level: string }[], grantedBy?: string) => post<AdminPermission[]>('/admin/permissions/batch', { items, grantedBy })
export const deleteAdminPermission = (id: string) => del(`/admin/permissions/${id}`)
export const revokeAdminPermission = (userId: string, serviceId: string) => del(`/admin/permissions/revoke/${userId}/${serviceId}`)

// === 邀请码管理 ===

export interface InviteCode {
  id: number
  code: string
  createdBy?: string
  maxUses: number
  usedCount: number
  isActive: boolean
  remark?: string
  expiresAt?: string
  lastUsedAt?: string
  createdAt: string
  updatedAt: string
}

export const getInviteCodes = (params?: { page?: number; pageSize?: number; isActive?: boolean }) =>
  get<{ data: InviteCode[]; total: number; page: number; pageSize: number }>('/admin/invites', params)

export const createInviteCode = (data: { code?: string; maxUses?: number; expiresAt?: string; remark?: string }) =>
  post<InviteCode>('/admin/invites', data)

export const updateInviteCode = (id: number, data: { isActive?: boolean; maxUses?: number; expiresAt?: string; remark?: string }) =>
  put<InviteCode>(`/admin/invites/${id}`, data)

export const deleteInviteCode = (id: number) =>
  del(`/admin/invites/${id}`)

// === 公告管理 ===

export interface Announcement {
  id: number
  title: string
  content: string
  version?: string
  type: string
  isPublished: boolean
  isPinned: boolean
  commitRange?: string
  readBy: string
  createdAt: string
  updatedAt: string
}

export const getAnnouncements = (params?: { page?: number; pageSize?: number; isPublished?: boolean }) =>
  get<{ data: Announcement[]; total: number; page: number; pageSize: number }>('/announcements/admin', params)

export const createAnnouncement = (data: { title: string; content: string; version?: string; type?: string; isPublished?: boolean; isPinned?: boolean }) =>
  post<Announcement>('/announcements/admin', data)

export const deleteAnnouncement = (id: number) =>
  del(`/announcements/admin/${id}`)
