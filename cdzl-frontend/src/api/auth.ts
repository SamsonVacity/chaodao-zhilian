/**
 * 认证相关 API
 * 包含登录、注册、Token 刷新、获取用户信息
 */
import { get } from './request'
import { post } from './admin'

// === 登录 ===
export interface LoginParams {
  username: string
  password: string
}

export interface LoginResponse {
  accessToken: string
  refreshToken: string
  expiresIn: number
  user: {
    id: string
    username: string
    email: string
    nickname?: string
    avatar?: string
  }
}

export const login = (data: LoginParams) => {
  return post<LoginResponse>('/auth/login', data)
}

// 注册
export interface RegisterParams {
  username: string
  email?: string
  password: string
  nickname?: string
  inviteCode: string
}

export const register = (data: RegisterParams) => {
  return post<{ message: string }>('/auth/register', data)
}

// 刷新 Token
export interface RefreshTokenResponse {
  accessToken: string
  refreshToken: string
  expiresIn: number
}

export const refreshToken = (refreshToken: string) => {
  return post<RefreshTokenResponse>('/auth/refresh', { refreshToken })
}

// 获取用户信息
export interface UserProfile {
  id: string
  username: string
  email: string
  nickname?: string
  avatar?: string
  phone?: string
  bio?: string
  location?: string
  website?: string
  role?: string
  lastLoginAt?: string
  createdAt: string
}

export const getProfile = () => {
  return get<UserProfile>('/auth/profile')
}

// === 两步验证（MFA / TOTP）===

export interface MfaSetupResponse {
  secret: string
  otpauthUri: string
  qrDataUrl: string
}

export interface MfaStatusResponse {
  enabled: boolean
  recoveryCodesLeft: number
}

export interface MfaEnableResponse {
  enabled: boolean
  recoveryCodes: string[]
}
