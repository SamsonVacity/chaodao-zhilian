/**
 * cdzl-metrics 独立请求封装
 * 与主站 request.ts 完全隔离，互不影响
 */
import axios, { type AxiosInstance } from 'axios'

const METRICS_BASE = '/metrics-api'

const metricsRequest: AxiosInstance = axios.create({
  baseURL: METRICS_BASE,
  timeout: 8000,
  headers: { 'Content-Type': 'application/json' },
})

// 无 token 拦截器，无 401 跳转，完全独立

export default metricsRequest
