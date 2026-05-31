/**
 * 管理后台专用 API
 * 对接后端 admin-backend（端口 3100）的 /admin/* 接口
 * 包含：角色管理、服务管理、操作审计、用户管理、权限管理
 *
 * 通过 /admin-api 代理到后端，路径格式：/admin-api/api/v1/admin/...
 */
import axios from 'axios'
import { ElMessage } from 'element-plus'

// Admin API 通过 /admin-api 代理到 admin-backend（端口 3100）
// In dev, proxied via /admin-api → localhost:3100/api/v1
const adminRequest = axios.create({
  baseURL: '/admin-api/api/v1',
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
})

// 请求拦截器 - 复用 auth token
adminRequest.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// 防止 401 重复重定向
let isRedirectingToLogin = false

// 响应拦截器
adminRequest.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const message = error.response?.data?.message || error.message || '请求失败'
    const isLoginRequest = error.config?.url?.includes('/admin/auth/login')
    
    // 登录请求返回 401 是正常的（用户名或密码错误），不应触发重定向
    if (error.response?.status === 401 && !isLoginRequest) {
      if (!isRedirectingToLogin) {
        isRedirectingToLogin = true
        localStorage.removeItem('token')
        localStorage.removeItem('refreshToken')
        localStorage.removeItem('user')
        ElMessage.error('登录已过期，请重新登录')
        setTimeout(() => {
          window.location.href = '/login'
        }, 500)
      }
    } else {
      ElMessage.error(message)
    }
    return Promise.reject(error)
  }
)

export default adminRequest

// 便捷方法
const get = <T>(url: string, params?: any) => adminRequest.get<T>(url, { params }) as Promise<T>
const post = <T>(url: string, data?: any) => adminRequest.post<T>(url, data) as Promise<T>
const put = <T>(url: string, data?: any) => adminRequest.put<T>(url, data) as Promise<T>
const patch = <T>(url: string, data?: any) => adminRequest.patch<T>(url, data) as Promise<T>
const del = <T>(url: string) => adminRequest.delete<T>(url) as Promise<T>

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
}

export interface UpdateServiceDto {
  displayName?: string
  description?: string
  url?: string
  internalEndpoint?: string
  healthCheckUrl?: string
  iconUrl?: string
  sortOrder?: number
}

export const getAdminServices = () => get<AdminService[]>('/admin/services')
export const getAdminService = (id: string) => get<AdminService>(`/admin/services/${id}`)
export const createService = (data: CreateServiceDto) => post<AdminService>('/admin/services', data)
export const updateService = (id: string, data: UpdateServiceDto) => put<AdminService>(`/admin/services/${id}`, data)
export const updateServiceStatus = (id: string, status: string) => patch(`/admin/services/${id}/status`, { status })
export const deleteService = (id: string) => del(`/admin/services/${id}`)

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
  action: string
  resource: string
  resourceId?: string
  details?: any
  ip?: string
  userAgent?: string
  createdAt: string
}

export interface QueryAuditParams {
  page?: number
  limit?: number
  userId?: string
  action?: string
  resource?: string
}

export interface PaginatedAuditResponse {
  data: AuditLog[]
  total: number
  page: number
  limit: number
}

export const getAuditLogs = (params?: QueryAuditParams) => get<PaginatedAuditResponse>('/admin/audit', params)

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

export const getAdminPermissions = (params?: { userId?: string; serviceId?: string }) => get<AdminPermission[]>('/admin/permissions', params)
export const upsertAdminPermission = (userId: string, serviceId: string, level: string, grantedBy?: string) => post<AdminPermission>('/admin/permissions', { userId, serviceId, level, grantedBy })
export const batchUpsertAdminPermissions = (items: { userId: string; serviceId: string; level: string }[], grantedBy?: string) => post<AdminPermission[]>('/admin/permissions/batch', { items, grantedBy })
export const deleteAdminPermission = (id: string) => del(`/admin/permissions/${id}`)
export const revokeAdminPermission = (userId: string, serviceId: string) => del(`/admin/permissions/revoke/${userId}/${serviceId}`)
