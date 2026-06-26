import { getAuthToken, refreshAccessToken, resolveHttpUrl } from './config'

export class HttpError extends Error {
  status: number
  statusText: string
  body: unknown

  constructor(response: Response, body: unknown) {
    super(`HTTP ${response.status} ${response.statusText}`.trim())
    this.name = 'HttpError'
    this.status = response.status
    this.statusText = response.statusText
    this.body = body
  }
}

export interface FetchJsonOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  timeoutMs?: number
}

function mergeHeaders(headers?: HeadersInit, hasBody = false): Headers {
  const merged = new Headers(headers)
  if (hasBody && !merged.has('Content-Type')) {
    merged.set('Content-Type', 'application/json')
  }
  // 确保 fetch() 调用也携带 JWT token（axios 拦截器只对 axios 实例生效）
  if (!merged.has('Authorization')) {
    const token = getAuthToken()
    if (token) merged.set('Authorization', `Bearer ${token}`)
  }
  return merged
}

function composeAbortSignal(signal?: AbortSignal | null, timeoutMs?: number): {
  signal?: AbortSignal
  cleanup: () => void
} {
  if (!timeoutMs) {
    return { signal: signal ?? undefined, cleanup: () => {} }
  }
  const controller = new AbortController()
  const abort = () => controller.abort()
  const timer = window.setTimeout(abort, timeoutMs)

  if (signal?.aborted) {
    abort()
  } else {
    signal?.addEventListener('abort', abort, { once: true })
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    },
  }
}

async function readResponseBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined
  const text = await response.text()
  if (!text.trim()) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/** 一次 fetch 后处理 401：刷新 token 并重试一次 */
async function fetchWithTokenRetry(
  url: string,
  init: RequestInit,
): Promise<Response> {
  const resp = await fetch(url, init)
  if (resp.status !== 401) return resp

  const newToken = await refreshAccessToken()
  if (!newToken) {
    localStorage.removeItem('token')
    localStorage.removeItem('refreshToken')
    localStorage.removeItem('user')
    window.location.href = '/login'
    return resp
  }

  // 重试：注入新 token
  const h = new Headers(init.headers)
  h.set('Authorization', `Bearer ${newToken}`)
  return fetch(url, { ...init, headers: h })
}

export async function fetchJson<T>(absolutePathFromRoot: string, options: FetchJsonOptions = {}): Promise<T> {
  const { body, timeoutMs, signal, headers, ...rest } = options
  const hasBody = body !== undefined
  const abort = composeAbortSignal(signal, timeoutMs)
  try {
    const response = await fetchWithTokenRetry(resolveHttpUrl(absolutePathFromRoot), {
      ...rest,
      signal: abort.signal,
      headers: mergeHeaders(headers, hasBody),
      body: hasBody ? JSON.stringify(body) : undefined,
    })
    const data = await readResponseBody(response)
    if (!response.ok) {
      throw new HttpError(response, data)
    }
    return data as T
  } finally {
    abort.cleanup()
  }
}

export async function fetchOk(absolutePathFromRoot: string, options: FetchJsonOptions = {}): Promise<Response> {
  const { timeoutMs, signal, body, headers, ...rest } = options
  const hasBody = body !== undefined
  const abort = composeAbortSignal(signal, timeoutMs)
  try {
    const response = await fetchWithTokenRetry(resolveHttpUrl(absolutePathFromRoot), {
      ...rest,
      signal: abort.signal,
      headers: mergeHeaders(headers, hasBody),
      body: hasBody ? JSON.stringify(body) : undefined,
    })
    if (!response.ok) {
      throw new HttpError(response, await readResponseBody(response))
    }
    return response
  } finally {
    abort.cleanup()
  }
}

export function fetchUrl(absolutePathFromRoot: string): string {
  return resolveHttpUrl(absolutePathFromRoot)
}
