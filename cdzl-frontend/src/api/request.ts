/**
 * HTTP 请求封装层
 *
 * 基于 axios 创建统一的请求实例，处理：
 * - 请求拦截：自动附加 Authorization Bearer Token
 * - 响应拦截：401 自动 refreshToken → 重试；刷新失败跳转登录
 * - 提供 get/post/put/patch/del 便捷方法
 */
import axios, { type AxiosInstance, type AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { ElMessage } from 'element-plus'
import router from '@/router'
import { useAuthStore } from '@/stores/auth'
import { getFriendlyMessage } from './error-messages'

// API 基础地址，可通过环境变量 VITE_API_BASE_URL 覆盖
const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1'

// ── Token 刷新队列（防止多个 401 请求同时触发刷新）──
let isRefreshing = false
let refreshQueue: Array<() => void> = []

function processQueue() {
  const q = refreshQueue
  refreshQueue = []
  q.forEach(fn => fn())
}

// 创建 axios 实例
const axiosRequest: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json'
  }
})

// 请求拦截器 — 自动附加 Token
axiosRequest.interceptors.request.use(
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

// 响应拦截器 — 统一错误处理 + 401 自动刷新
axiosRequest.interceptors.response.use(
  (response) => {
    return response.data
  },
  async (error: AxiosError<{ message?: string; error?: { message?: string } }>) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean }

    // ── 401 自动刷新 Token ──
    if (error.response?.status === 401 && !originalRequest?._retry) {
      const url = originalRequest?.url || ''
      const isMainBackend = !url.includes('/models/')
      const isAuthRequest = url.includes('/auth/')

      // models 等子服务的 401 不刷新；auth 自身请求不刷新（避免死循环）
      if (!isMainBackend || isAuthRequest) {
        const message = getFriendlyMessage(error)
        ElMessage.error(message)
        return Promise.reject(error)
      }

      // 已经在刷新中，加入队列等待
      if (isRefreshing) {
        return new Promise(resolve => {
          refreshQueue.push(() => {
            originalRequest.headers.Authorization = `Bearer ${useAuthStore().token}`
            resolve(request(originalRequest))
          })
        })
      }

      originalRequest._retry = true
      isRefreshing = true

      try {
        const authStore = useAuthStore()
        const storedRefreshToken = authStore.refreshToken || localStorage.getItem('refreshToken')
        if (!storedRefreshToken) throw new Error('no refresh token')

        // 用原始 axios（不走拦截器）调 refresh 接口，避免死循环
        // 【2026-11-29 修复】后端返回 { code, message, data:{ accessToken, refreshToken } }，
        // 原代码直接从 res.data 解构，拿到的 accessToken 是 undefined，续期一直静默失败。
        const res = await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken: storedRefreshToken })
        const payload = res.data?.data ?? res.data
        const { accessToken, refreshToken: newRefreshToken } = payload || {}
        if (!accessToken) throw new Error('refresh failed')

        // 更新 store 和 localStorage
        authStore.token = accessToken
        if (newRefreshToken) {
          authStore.refreshToken = newRefreshToken
          localStorage.setItem('refreshToken', newRefreshToken)
        }
        localStorage.setItem('token', accessToken)

        // 重放排队请求
        processQueue()

        // 重试原请求
        originalRequest.headers.Authorization = `Bearer ${accessToken}`
        return request(originalRequest)
      } catch (refreshError) {
        processQueue()
        // 刷新失败 → 清除登录态
        const authStore = useAuthStore()
        authStore.logout()
        ElMessage.error('登录已过期，请重新登录')
        router.push('/login')
        return Promise.reject(refreshError)
      } finally {
        isRefreshing = false
      }
    }

    // ── 非 401 错误或二次 401（刷新后仍失败）──
    const message = getFriendlyMessage(error)
    ElMessage.error(message)
    return Promise.reject(error)
  }
)

/** The interceptor returns response.data, so expose data-level promises to callers. */
interface DataRequest {
  <T = any>(config: any): Promise<T>
  get<T = any>(url: string, config?: any): Promise<T>
  post<T = any>(url: string, data?: any, config?: any): Promise<T>
  put<T = any>(url: string, data?: any, config?: any): Promise<T>
  patch<T = any>(url: string, data?: any, config?: any): Promise<T>
  delete<T = any>(url: string, config?: any): Promise<T>
}

const request = axiosRequest as unknown as DataRequest
export default request

// 便捷方法 — 简化调用姿势
export const get = <T>(url: string, params?: any) => request.get<T>(url, { params })
export const post = <T>(url: string, data?: any) => request.post<T>(url, data)
export const put = <T>(url: string, data?: any) => request.put<T>(url, data)
export const patch = <T>(url: string, data?: any) => request.patch<T>(url, data)
export const del = <T>(url: string) => request.delete<T>(url)
