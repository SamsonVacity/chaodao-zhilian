/**
 * 墨枢 PlotPilot — 世界线演化 API
 * 状态管理、演化动作、门禁检查、补丁
 */
import request from '../request'

// 后端 evolution controller: @Controller('novels')，全局前缀 api/v1/plot
// 实际路径: /api/v1/plot/novels/...
const BASE = '/plot/novels'

// ============ 演化分支（原有） ============
export const plotEvolutionsApi = {
  list: (novelId: string) => request.get(`${BASE}/evolutions?novelId=${novelId}`),
  get: (id: string) => request.get(`${BASE}/evolutions/${id}`),
  create: (data: any) => request.post(`${BASE}/evolutions`, data),
  update: (id: string, data: any) => request.put(`${BASE}/evolutions/${id}`, data),
  delete: (id: string) => request.delete(`${BASE}/evolutions/${id}`),
  forkBranch: (id: string, data: any) => request.post(`${BASE}/evolutions/${id}/branch`, data),
  activateBranch: (id: string) => request.post(`${BASE}/evolutions/${id}/activate`),
  addNode: (evolutionId: string, data: any) => request.post(`${BASE}/evolutions/${evolutionId}/nodes`, data),
  listNodes: (evolutionId: string) => request.get(`${BASE}/evolutions/${evolutionId}/nodes`),
  getTree: (evolutionId: string) => request.get(`${BASE}/evolutions/${evolutionId}/tree`),
}

// ============ 演化状态 ============
export const plotEvolutionStateApi = {
  /** 获取当前演化状态（场景状态、情感残留、已完成事件数） */
  getState: (novelId: string, chapter?: number) =>
    request.get(`${BASE}/${novelId}/evolution/state`, { params: { chapter } }),

  /** 获取全章演化状态列表 */
  listStates: (novelId: string) =>
    request.get(`${BASE}/${novelId}/evolution/states`),
}

// ============ 演化动作 ============
export const plotEvolutionActionsApi = {
  /** 获取演化动作日志 */
  list: (novelId: string, params?: { chapter?: number; actionType?: string; limit?: number }) =>
    request.get(`${BASE}/${novelId}/evolution/actions`, { params }),

  /** 提交演化动作 */
  submit: (novelId: string, data: {
    chapter: number
    actionType: 'SET_SCENE_STATE' | 'SET_EMOTIONAL_RESIDUE' | 'COMPLETE_EVENT'
    payload: any
    confidence?: number
  }) => request.post(`${BASE}/${novelId}/evolution/actions`, data),
}

// ============ 门禁检查 ============
export const plotEvolutionGateApi = {
  /** 执行门禁检查 */
  check: (novelId: string, data: {
    chapterOutline: string
    chapter?: number
  }) => request.post(`${BASE}/${novelId}/evolution/gate-check`, data),

  /** 获取历史门禁检查记录 */
  history: (novelId: string, chapter?: number) =>
    request.get(`${BASE}/${novelId}/evolution/gate-checks`, { params: { chapter } }),
}

// ============ 补丁 ============
export const plotEvolutionPatchApi = {
  /** 获取当前补丁 */
  get: (novelId: string) =>
    request.get(`${BASE}/${novelId}/evolution/patches`),

  /** 应用人工覆盖补丁 */
  apply: (novelId: string, data: {
    patches: Record<string, any>
    note?: string
  }) => request.post(`${BASE}/${novelId}/evolution/patches/apply`, data),

  /** 获取补丁历史 */
  history: (novelId: string) =>
    request.get(`${BASE}/${novelId}/evolution/patches/history`),
}
