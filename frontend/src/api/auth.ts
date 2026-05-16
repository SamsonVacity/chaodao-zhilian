import { get, post } from './request'

// 登录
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
  email: string
  password: string
  nickname?: string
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
  createdAt: string
}

export const getProfile = () => {
  return get<UserProfile>('/auth/profile')
}

// 重置密码
export const resetPassword = (email: string) => {
  return post<{ message: string }>('/auth/reset-password', { email })
}
