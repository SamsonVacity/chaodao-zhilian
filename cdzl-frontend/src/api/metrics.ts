/**
 * cdzl-metrics 独立请求封装
 * 与主站 request.ts 完全隔离，互不影响
 */
import axios, { type AxiosInstance } from 'axios'
import { useAuthStore } from '@/stores/auth'

const METRICS_BASE = '/metrics-api'

const metricsRequest: AxiosInstance = axios.create({
  baseURL: METRICS_BASE,
  timeout: 8000,
  headers: { 'Content-Type': 'application/json' },
})

// 添加 token 拦截器
metricsRequest.interceptors.request.use((config) => {
  try {
    const authStore = useAuthStore()
    if (authStore.token) {
      config.headers.Authorization = `Bearer ${authStore.token}`
    }
  } catch { /* ignore */ }
  return config
})

export default metricsRequest
