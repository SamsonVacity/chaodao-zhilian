/**
 * HTTP 请求封装层
 *
 * 基于 axios 创建统一的请求实例，处理：
 * - 请求拦截：自动附加 Authorization Bearer Token
 * - 响应拦截：统一错误处理、401 自动跳转登录
 * - 提供 get/post/put/patch/del 便捷方法
 */
import axios, { type AxiosInstance, type AxiosError } from 'axios'
import { ElMessage } from 'element-plus'
import router from '@/router'
import { useAuthStore } from '@/stores/auth'
import { getFriendlyMessage } from './error-messages'

// API 基础地址，可通过环境变量 VITE_API_BASE_URL 覆盖
const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1'

// 401 去重：避免 token 过期时多个请求同时弹出错误
let authErrorShown = false
let authErrorTimer: ReturnType<typeof setTimeout> | null = null

// 创建 axios 实例
const request: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json'
  }
})

// 请求拦截器 — 自动附加 Token
request.interceptors.request.use(
  (config) => {
    const authStore = useAuthStore()
    if (authStore.token) {
      config.headers.Authorization = `Bearer ${authStore.token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// 响应拦截器 — 统一错误处理
request.interceptors.response.use(
  (response) => {
    return response.data
  },
  (error: AxiosError<{ message?: string; error?: { message?: string } }>) => {
    const message = getFriendlyMessage(error)

    // 401 未授权 → 仅主后端的 401 才清除登录态（models 等子服务的 401 只报错）
    if (error.response?.status === 401) {
      const url = error.config?.url || ''
      const isMainBackend = !url.includes('/models/')
      if (isMainBackend && !authErrorShown) {
        authErrorShown = true
        const authStore = useAuthStore()
        authStore.logout()
        router.push('/login')
        ElMessage.error('登录已过期，请重新登录')
        // 3 秒后重置，允许后续错误再次提示（防止登录后仍被屏蔽）
        if (authErrorTimer) clearTimeout(authErrorTimer)
        authErrorTimer = setTimeout(() => { authErrorShown = false }, 3000)
      }
    } else {
      ElMessage.error(message)
    }

    return Promise.reject(error)
  }
)

export default request

// 便捷方法 — 简化调用姿势
export const get = <T>(url: string, params?: any) => request.get<T>(url, { params })
export const post = <T>(url: string, data?: any) => request.post<T>(url, data)
export const put = <T>(url: string, data?: any) => request.put<T>(url, data)
export const patch = <T>(url: string, data?: any) => request.patch<T>(url, data)
export const del = <T>(url: string) => request.delete<T>(url)
