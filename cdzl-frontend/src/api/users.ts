/**
 * 用户管理 API（旧版，对接 /users 接口）
 * 包含用户 CRUD、角色/状态修改、权限管理
 * 注意：管理后台使用 admin.ts 中的 /admin/users 接口
 */
import { get, post, put, patch, del } from './request'
import type { PaginatedResult } from './products'

// 用户角色枚举
export enum UserRole {
  ADMIN = 'admin',
  MAINTAINER = 'maintainer',
  SENIOR = 'senior',
  USER = 'user',
  GUEST = 'guest',
}

export const UserRoleLabels: Record<UserRole, string> = {
  [UserRole.ADMIN]: '管理员',
  [UserRole.MAINTAINER]: '维护者',
  [UserRole.SENIOR]: '高级用户',
  [UserRole.USER]: '普通用户',
  [UserRole.GUEST]: '访客',
}

export const UserRoleColors: Record<UserRole, string> = {
  [UserRole.ADMIN]: '#f56c6c',
  [UserRole.MAINTAINER]: '#e6a23c',
  [UserRole.SENIOR]: '#409eff',
  [UserRole.USER]: '#67c23a',
  [UserRole.GUEST]: '#909399',
}

// 用户信息类型
export interface UserInfo {
  id: string
  username: string
  email: string
  nickname?: string
  avatar?: string
  role: UserRole
  isActive: boolean
  lastLoginAt?: string
  createdAt: string
  updatedAt: string
}

// 查询用户参数
export interface QueryUserParams {
  keyword?: string
  role?: UserRole
  isActive?: boolean
  page?: number
  limit?: number
}

// 更新用户参数
export interface UpdateUserDto {
  nickname?: string
  avatar?: string
  role?: UserRole
  isActive?: boolean
}

// === 权限相关 ===

export enum PermissionLevel {
  READ = 'read',
  WRITE = 'write',
  ADMIN = 'admin',
}

export const PermissionLevelLabels: Record<PermissionLevel, string> = {
  [PermissionLevel.READ]: '只读',
  [PermissionLevel.WRITE]: '读写',
  [PermissionLevel.ADMIN]: '管理',
}

// 微服务类型
export interface ServiceInfo {
  id: string
  name: string
  displayName?: string
  url: string
  status: string
  healthCheckUrl?: string
  createdAt: string
  updatedAt: string
}

// 权限记录类型
export interface ServicePermission {
  id: string
  userId: string
  serviceId: string
  level: PermissionLevel
  user?: UserInfo
  service?: ServiceInfo
  createdAt: string
  updatedAt: string
}

// === API 方法 ===

// 获取用户列表（管理员）
export const getUsers = (params?: QueryUserParams) => {
  return get<PaginatedResult<UserInfo>>('/users', params)
}

// 创建用户（管理员）
export const createUser = (data: { username: string; email: string; password: string; role?: UserRole; nickname?: string }) => {
  return post<UserInfo>('/users', data)
}

// 获取单个用户
export const getUser = (id: string) => {
  return get<UserInfo>(`/users/${id}`)
}

// 更新用户信息
export const updateUser = (id: string, data: UpdateUserDto) => {
  return put<UserInfo>(`/users/${id}`, data)
}

// 更新用户角色
export const updateUserRole = (id: string, role: UserRole) => {
  return patch(`/users/${id}/role`, { role })
}

// 更新用户状态
export const updateUserStatus = (id: string, isActive: boolean) => {
  return patch(`/users/${id}/status`, { isActive })
}

// 删除用户
export const deleteUser = (id: string) => {
  return del(`/users/${id}`)
}

// === 权限 API ===

// 获取所有权限
export const getPermissions = (params?: { userId?: string; serviceId?: string }) => {
  return get<ServicePermission[]>('/permissions', params)
}

// 获取用户权限
export const getUserPermissions = (userId: string) => {
  return get<ServicePermission[]>(`/permissions?userId=${userId}`)
}

// 创建/更新单条权限
export const upsertPermission = (userId: string, serviceId: string, level: PermissionLevel) => {
  return post<ServicePermission>('/permissions', { userId, serviceId, level })
}

// 批量更新用户权限
export const batchUpsertPermissions = (userId: string, permissions: { serviceId: string; level: PermissionLevel }[]) => {
  return post<ServicePermission[]>('/permissions/batch', { userId, permissions })
}

// 删除权限
export const deletePermission = (id: string) => {
  return del(`/permissions/${id}`)
}

// 撤销权限
export const revokePermission = (userId: string, serviceId: string) => {
  return del(`/permissions/revoke/${userId}/${serviceId}`)
}
