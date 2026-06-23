/**
 * 墨枢 PlotPilot — 长期记忆 API
 * 记忆原子、角色投射、上下文编译、数据导入
 */
import request from '../request'

// 后端 memory controller: @Controller('novels')，全局前缀 api/v1/plot
// 实际路径: /api/v1/plot/novels/...
const BASE = '/plot/novels'

// ============ 记忆原子 ============
export const plotMemoryAtomsApi = {
  /** 列出记忆原子 */
  list: (novelId: string, params?: {
    entityType?: string
    kind?: string
    chapter?: number
    keyword?: string
    limit?: number
    offset?: number
  }) => request.get(`${BASE}/${novelId}/memory/atoms`, { params }),

  /** 获取单个原子 */
  get: (novelId: string, atomId: string) =>
    request.get(`${BASE}/${novelId}/memory/atoms/${atomId}`),

  /** 创建记忆原子 */
  create: (novelId: string, data: {
    entityType: string
    entityId?: string
    kind: string
    content: string
    chapter?: number
    importance?: number
    tags?: string[]
  }) => request.post(`${BASE}/${novelId}/memory/atoms`, data),

  /** 更新记忆原子 */
  update: (novelId: string, atomId: string, data: any) =>
    request.patch(`${BASE}/${novelId}/memory/atoms/${atomId}`, data),

  /** 删除记忆原子 */
  delete: (novelId: string, atomId: string) =>
    request.delete(`${BASE}/${novelId}/memory/atoms/${atomId}`),
}

// ============ 角色投射 ============
export const plotProjectionApi = {
  /** 获取角色投射 */
  get: (novelId: string, characterId: string) =>
    request.get(`${BASE}/${novelId}/memory/projection/${characterId}`),

  /** 列出所有角色投射摘要 */
  list: (novelId: string) =>
    request.get(`${BASE}/${novelId}/memory/projections`),
}

// ============ 上下文编译 ============
export const plotContextApi = {
  /** 编译指定章节的上下文（T0/T1/T2/T3） */
  compile: (novelId: string, chapter: number) =>
    request.post(`${BASE}/${novelId}/memory/context/compile`, { chapter }),

  /** 获取已编译的上下文 */
  get: (novelId: string, chapter: number) =>
    request.get(`${BASE}/${novelId}/memory/context/compilation`, { params: { chapter } }),
}

// ============ 数据导入 ============
export const plotMemoryImportApi = {
  /** 从遗留数据导入 */
  import: (novelId: string, data?: {
    source?: string
    format?: string
    data?: any
  }) => request.post(`${BASE}/${novelId}/memory/import-legacy`, data || {}),

  /** 获取导入状态 */
  status: (novelId: string, taskId: string) =>
    request.get(`${BASE}/${novelId}/memory/import-legacy/${taskId}/status`),
}

// ============ 原有 API（保持兼容） ============
export const plotMemoriesApi = {
  list: (novelId: string, params?: any) => request.get(`${BASE}/memories`, { params: { novelId, ...params } }),
  get: (id: string) => request.get(`${BASE}/memories/${id}`),
  create: (data: any) => request.post(`${BASE}/memories`, data),
  update: (id: string, data: any) => request.patch(`${BASE}/memories/${id}`, data),
  delete: (id: string) => request.delete(`${BASE}/memories/${id}`),
  search: (novelId: string, query: string, filters?: any) =>
    request.post(`${BASE}/memories/search`, { novelId, query, ...filters }),
  recall: (novelId: string, context: any) =>
    request.post(`${BASE}/memories/recall`, { novelId, context }),
  getCharacterMemories: (novelId: string, characterId: string) =>
    request.get(`${BASE}/memories/character/${novelId}/${characterId}`),
}
