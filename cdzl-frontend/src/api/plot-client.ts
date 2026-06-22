/**
 * PlotPilot 专用 API 客户端
 * baseURL: /api/v1/plot — 经 Nginx 路由到端口 18005
 */
import axios from 'axios'
import type { AxiosInstance, AxiosResponse } from 'axios'

const apiClient: AxiosInstance = axios.create({
  baseURL: '/api/v1/plot',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' }
})

// 请求拦截器 — 附加 JWT Token
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// 响应拦截器 — 统一错误处理
apiClient.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('token')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

/** 简化的响应提取 */
function get<T = any>(url: string, params?: any): Promise<T> {
  return apiClient.get(url, { params }).then((r: AxiosResponse) => r.data)
}
function post<T = any>(url: string, data?: any): Promise<T> {
  return apiClient.post(url, data).then((r: AxiosResponse) => r.data)
}
function put<T = any>(url: string, data?: any): Promise<T> {
  return apiClient.put(url, data).then((r: AxiosResponse) => r.data)
}
function patch<T = any>(url: string, data?: any): Promise<T> {
  return apiClient.patch(url, data).then((r: AxiosResponse) => r.data)
}
function del<T = any>(url: string): Promise<T> {
  return apiClient.delete(url).then((r: AxiosResponse) => r.data)
}

export { apiClient, get, post, put, patch, del }
