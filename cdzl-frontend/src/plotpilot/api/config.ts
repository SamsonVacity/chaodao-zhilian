import axios, { type AxiosError, type AxiosRequestConfig } from 'axios'

// ─── cdzl-frontend 适配：API 前缀 /plotpilot，JWT token ───
const AUTH_TOKEN_KEY = 'token'

function getToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY)
  } catch {
    return null
  }
}

export const API_BASE_URL = '/plotpilot/api/v1'

const axiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
})

export const apiAxios = axiosInstance

/** 旧版 /api 路由兼容 */
export const legacyBookHttp = axios.create({
  baseURL: '/plotpilot/api/v1',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
})
legacyBookHttp.interceptors.response.use(response => response.data)

export const legacyStatsHttp = axios.create({
  baseURL: '/plotpilot/api/v1',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
})
legacyStatsHttp.interceptors.response.use(response => {
  const body = response.data
  if (body && typeof body === 'object' && 'success' in body && (body as any).success === true && 'data' in body) {
    return (body as any).data
  }
  return body
})

function resolveHttpUrl(absolutePathFromRoot: string): string {
  if (!absolutePathFromRoot.startsWith('/')) {
    throw new Error(`resolveHttpUrl: path must start with /, got: ${absolutePathFromRoot}`)
  }
  // 如果路径已经是 /plotpilot/... 则直接返回，否则自动加上 /plotpilot 前缀
  // 兼容旧版 /api/v1/... 路径自动迁移
  if (absolutePathFromRoot.startsWith('/plotpilot/') || absolutePathFromRoot.startsWith('/plotpilot?')) {
    return absolutePathFromRoot
  }
  // 旧版 /api/v1/... 路径自动映射到 /plotpilot/api/v1/...
  if (absolutePathFromRoot.startsWith('/api/v1/')) {
    return '/plotpilot' + absolutePathFromRoot
  }
  return API_BASE_URL + absolutePathFromRoot
}
export { resolveHttpUrl }

// ─── JWT 请求拦截器 ───
axiosInstance.interceptors.request.use(config => {
  const token = getToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

legacyBookHttp.interceptors.request.use(config => {
  const token = getToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

legacyStatsHttp.interceptors.request.use(config => {
  const token = getToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// ─── 响应拦截器 ───
axiosInstance.interceptors.response.use(
  response => response.data,
  err => {
    const axErr = err as AxiosError
    if (axErr.code === 'ERR_CANCELED' || axErr.name === 'CanceledError') {
      return Promise.reject(axErr)
    }
    // 401 时触发全局登录事件
    if (axErr.response?.status === 401) {
      window.dispatchEvent(new CustomEvent('cdzl:auth-expired'))
    }
    return Promise.reject(axErr)
  },
)

export async function initApiClient(): Promise<void> {
  // cdzl-frontend 不需要 Tauri 动态端口，直接返回
  console.log('[PlotPilot] API baseURL:', API_BASE_URL)
}

export interface ApiClient {
  get<T>(url: string, config?: AxiosRequestConfig): Promise<T>
  post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T>
  put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T>
  patch<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T>
  delete<T>(url: string, config?: AxiosRequestConfig): Promise<T>
}

export const apiClient: ApiClient = axiosInstance as unknown as ApiClient

// ─── SSE 章节流 ───
export interface ChapterStreamEvent {
  type: 'connected' | 'outline_planning' | 'beats_planned' | 'chapter_start' | 'chapter_chunk' | 'chapter_content' | 'autopilot_stopped' | 'paused_for_review' | 'heartbeat'
  message: string
  timestamp: string
  metadata?: Record<string, unknown>
}

export function subscribeChapterStream(
  novelId: string,
  handlers: Record<string, any>,
): AbortController {
  const ctrl = new AbortController()
  void (async () => {
    let streamTerminal: 'stopped' | 'review' | 'idle' | null = null
    try {
      const streamUrl = `/plotpilot/api/v1/novels/${novelId}/stream`
      const token = getToken()
      const headers: Record<string, string> = {
        'Accept': 'text/event-stream',
        'Cache-Control': 'no-cache',
      }
      if (token) headers['Authorization'] = `Bearer ${token}`
      const res = await fetch(streamUrl, { signal: ctrl.signal, headers })
      if (!res.ok || !res.body) {
        handlers.onError?.(new Error(`HTTP ${res.status}`))
        handlers.onDisconnected?.()
        return
      }
      handlers.onConnected?.()
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (value) buffer += decoder.decode(value, { stream: true })
        const sepIdx = buffer.indexOf('\n\n')
        if (sepIdx >= 0) {
          const block = buffer.slice(0, sepIdx)
          buffer = buffer.slice(sepIdx + 2)
          for (const line of block.split('\n')) {
            if (!line.startsWith('data: ')) continue
            try {
              const event = JSON.parse(line.slice(6))
              if (event.type === 'autopilot_stopped') streamTerminal = 'stopped'
              else if (event.type === 'paused_for_review') streamTerminal = 'review'
              // dispatch to handlers based on type...
              if (event.type && handlers[`on${event.type.charAt(0).toUpperCase() + event.type.slice(1).replace(/_./g, (x: string) => x[1].toUpperCase())}`]) {
                // generic dispatch
              }
            } catch { /* skip malformed */ }
          }
        }
        if (done) break
      }
      if (!ctrl.signal.aborted) {
        handlers.onStreamEnd?.(streamTerminal || 'idle')
      }
    } catch (e: any) {
      if (e.name === 'AbortError') return
      handlers.onError?.(e instanceof Error ? e : new Error('Stream error'))
      handlers.onDisconnected?.()
    }
  })()
  return ctrl
}
