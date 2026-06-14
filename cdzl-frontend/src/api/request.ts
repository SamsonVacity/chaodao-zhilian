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
import { translateBackendMessage } from '@/utils/api-error'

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
    const rawMessage = error.response?.data?.message || error.message || '请求失败'

    // 用户友好错误消息映射
    const friendlyMessages: Record<string, string> = {
      'Network Error': '网络连接失败，请检查网络',
      'timeout': '请求超时，请稍后重试',
      'Request failed with status code 401': '登录已过期，请重新登录',
      'Request failed with status code 403': '没有权限执行此操作',
      'Request failed with status code 404': '请求的资源不存在',
      'Request failed with status code 409': '数据冲突，请刷新后重试',
      'Request failed with status code 422': '请求参数有误，请检查输入',
      'Request failed with status code 429': '请求过于频繁，请稍后重试',
      'Request failed with status code 500': '服务器内部错误，请稍后重试',
      'Request failed with status code 502': '服务暂时不可用，请稍后重试',
      'Request failed with status code 503': '服务维护中，请稍后重试',
      'Request failed with status code 504': '服务响应超时，请稍后重试',
    }

    // 从响应体中提取后端错误信息，兼容 { message } 和 { error: { message } } 两种格式
    const respData = error.response?.data as any
    const backendMessage = respData?.error?.message || respData?.message
    const message = translateBackendMessage(backendMessage) || friendlyMessages[rawMessage] || rawMessage

    // 401 未授权 → 仅主后端的 401 才清除登录态（models 等子服务的 401 只报错）
    if (error.response?.status === 401) {
      const url = error.config?.url || ''
      const isMainBackend = !url.includes('/models/')
      if (isMainBackend && !authErrorShown) {
        authErrorShown = true
        const authStore = useAuthStore()
        authStore.logout()
        router.push('/login')
        ElMessage.error(message || '认证失败，请检查登录状态')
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
