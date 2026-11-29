/**
 * 短剧进度看板接口（只读）
 *
 * 数据由 .88 上的 cdzl-drama sidecar 扫描项目目录得出，经主后端 `/api/v1/drama/*` 透传。
 * 前端只做展示与筛选，**不复算任何状态** —— 否则「看板说的」和「门禁认的」会分叉。
 */
import axios from 'axios'
import { useAuthStore } from '@/stores/auth'

/**
 * 独立 axios 实例（不复用 api/config 里的 apiAxios）：
 * 那个实例的响应拦截器会把 response.data 直接返回，语义和这里要的 `{code,message,data}`
 * 叠在一起容易绕晕；看板只读、接口少，独立一份更清楚。
 */
const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
})

http.interceptors.request.use((config) => {
  try {
    const token = useAuthStore().token
    if (token) config.headers.Authorization = `Bearer ${token}`
  } catch {
    /* pinia 还没就绪时忽略，靠 cookie 兜底 */
  }
  return config
})

http.interceptors.response.use(
  (response) => response,
  (err) => {
    // 令牌过期/被禁用：直接回登录页，别让看板停在「Request failed with status code 401」
    if (err?.response?.status === 401 && typeof window !== 'undefined') {
      window.location.href = '/login?redirect=/drama/progress'
    }
    return Promise.reject(err)
  },
)

// ---------- 类型 ----------

export type ScanCellState = 'passed' | 'stale' | 'draft' | 'empty' | 'locked'

export interface ScanStageDef {
  id: string
  name: string
  doc: string
  deps: string[]
  optional: boolean
  min_chars: number
  min_entries: number
  entry_prefix: string | null
}

export interface ScanGate {
  ok?: boolean
  reasons: string[]
  blocked_by: string[]
  warnings: string[]
}

export interface ScanCell {
  stage: string
  doc: string
  state: ScanCellState
  exists: boolean
  size: number
  chars: number
  entries: number
  mtime: number | null
  mtime_text: string | null
  conflict: boolean
  deps_ok: boolean
  min_chars: number
  min_entries: number
  entry_prefix: string | null
  recorded: { status?: string; at?: string; source?: string } | null
  gate: ScanGate | null
}

export interface ScanShot {
  id: string
  name: string
  has_video: boolean
}

export interface ScanVideo {
  episode: string
  name: string
  file: string
  shot?: string | null
  kind: string
  duration?: number | null
  host?: string
  location: 'local' | 'remote'
  size?: number | null
  thumb?: string | null
}

export interface ScanSummary {
  episode_count: number
  stage_count: number
  cells: number
  passed: number
  stale: number
  draft: number
  empty: number
  locked: number
  progress: number
  complete_episodes: number
  video_count: number
  video_bytes: number
}

export interface ScanNextAction {
  stage: string
  name: string
  doc: string
  state: ScanCellState
  hint: string
}

export interface ScanRow {
  episode: string
  cells: ScanCell[]
  next_action: ScanNextAction | null
  shots: ScanShot[]
}

export interface ScanProject {
  id: string
  title: string
  path: string
  created?: string | null
  updated?: string | null
  brief?: Record<string, string>
  project_id?: string | null
  format?: Record<string, unknown>
  episodes: string[]
  rows: ScanRow[]
  videos: ScanVideo[]
  summary: ScanSummary
  error?: string
}

export interface ScanAll {
  projects: ScanProject[]
  stages: ScanStageDef[]
  root: string
  root_exists: boolean
  allow_recheck: boolean
}

export interface ScanFile {
  rel: string
  name: string
  size: number
  mtime: number
  mtime_text: string
  ext: string
}

export interface ScanRecheck {
  project: string
  episode: string
  ok: boolean
  exit_code: number
  errors: { doc?: string; message: string }[]
  warnings: { doc?: string; message: string }[]
  stages: Record<string, { errors: string[]; warnings: string[]; ok: boolean }>
  unattributed: { errors: string[]; warnings: string[] }
  source: string
  raw: string
}

export interface DramaDoc {
  stage: string
  doc: string
  path: string
  text: string
}

// ---------- 请求 ----------

/**
 * 主后端有全局 TransformInterceptor，所有响应都包成 `{ code, message, data }`。
 * 看板沿用原 console 的写法（直接拿业务对象），所以在这里统一拆一层。
 */
const unwrap = <T>(body: any): T => {
  if (body && typeof body === 'object' && 'data' in body && 'code' in body) {
    return (body as { data: T }).data
  }
  return body as T
}

export const scanDramaAll = () =>
  http
    .get<ScanAll>('/drama/scan', { timeout: 30000 })
    .then((r) => unwrap<ScanAll>(r.data))

export const scanDramaProject = (id: string) =>
  http
    .get<ScanProject>(`/drama/scan/${encodeURIComponent(id)}`, { timeout: 30000 })
    .then((r) => unwrap<ScanProject>(r.data))

export const scanDramaFiles = (id: string) =>
  http
    .get<{ id: string; files: ScanFile[] }>(`/drama/scan/${encodeURIComponent(id)}/files`, {
      timeout: 30000,
    })
    .then((r) => unwrap<{ id: string; files: ScanFile[] }>(r.data).files)

/** 复核会跑官方脚本，可能几十秒（大项目要读全部文档），单独给长超时 */
export const scanDramaRecheck = (id: string, ep: string) =>
  http
    .post<ScanRecheck>(
      `/drama/scan/${encodeURIComponent(id)}/recheck`,
      {},
      { params: { ep }, timeout: 120000 },
    )
    .then((r) => unwrap<ScanRecheck>(r.data))

export const getDramaDoc = (id: string, stage: string, ep?: string) =>
  http
    .get<DramaDoc>(`/drama/projects/${encodeURIComponent(id)}/doc/${encodeURIComponent(stage)}`, {
      params: { ep },
      timeout: 30000,
    })
    .then((r) => unwrap<DramaDoc>(r.data))

/** 项目内文件的直链（图片/缩略图/文本）。走 <img> 的 src，不经过 axios。 */
export const dramaFileUrl = (id: string, rel: string) =>
  `/api/v1/drama/scan/${encodeURIComponent(id)}/file?rel=${encodeURIComponent(rel)}`

/** .188 上 ComfyUI 产物的代理地址（成片在远端，.88 上只有清单）。 */
export const dramaVideoUrl = (ep: string, name: string) =>
  `/api/v1/drama/scan/video?ep=${encodeURIComponent(ep)}&name=${encodeURIComponent(name)}`
