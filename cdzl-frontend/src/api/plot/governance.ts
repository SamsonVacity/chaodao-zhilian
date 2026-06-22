/**
 * 墨枢 PlotPilot — 叙事治理 API
 * 契约、预算、评估、故事线管理、审查动作
 */
import request from '../request'

const BASE = '/api/v1/plot/governance'

// ============ 叙事契约 ============
export const plotContractApi = {
  /** 获取叙事契约 */
  get: (novelId: string) =>
    request.get(`${BASE}/${novelId}/contract`),

  /** 更新叙事契约 */
  update: (novelId: string, data: {
    bookPromise?: string
    coreQuestion?: string
    themeAnchors?: string[]
    revealBudget?: Record<string, any>
  }) => request.put(`${BASE}/${novelId}/contract`, data),

  /** 创建叙事契约 */
  create: (novelId: string, data: any) =>
    request.post(`${BASE}/${novelId}/contract`, data),
}

// ============ 章节预算 ============
export const plotBudgetApi = {
  /** 获取所有章节预算 */
  list: (novelId: string) =>
    request.get(`${BASE}/${novelId}/budgets`),

  /** 获取单章预算 */
  get: (novelId: string, chapter: number) =>
    request.get(`${BASE}/${novelId}/budgets/${chapter}`),

  /** 设置章节预算 */
  set: (novelId: string, chapter: number, data: {
    maxNewStorylines?: number
    debtClosures?: number
    revealLevel?: number
    phase?: string
    wordCount?: number
  }) => request.put(`${BASE}/${novelId}/budgets/${chapter}`, data),

  /** 批量设置预算 */
  batchSet: (novelId: string, data: Record<number, any>) =>
    request.post(`${BASE}/${novelId}/budgets/batch`, data),
}

// ============ 治理评估 ============
export const plotEvaluateApi = {
  /** 对章节执行评估 */
  evaluate: (novelId: string, chapter: number) =>
    request.post(`${BASE}/${novelId}/evaluate`, { chapter }),

  /** 获取评估历史 */
  history: (novelId: string, chapter?: number) =>
    request.get(`${BASE}/${novelId}/evaluations`, { params: { chapter } }),

  /** 获取最新评估 */
  latest: (novelId: string, chapter: number) =>
    request.get(`${BASE}/${novelId}/evaluations/latest`, { params: { chapter } }),
}

// ============ 故事线管理 ============
export const plotStorylineApi = {
  /** 列出所有故事线 */
  list: (novelId: string) =>
    request.get(`${BASE}/${novelId}/storylines`),

  /** 获取故事线详情 */
  get: (novelId: string, storylineId: string) =>
    request.get(`${BASE}/${novelId}/storylines/${storylineId}`),

  /** 创建故事线 */
  create: (novelId: string, data: {
    title: string
    description?: string
    canonicalId?: string
  }) => request.post(`${BASE}/${novelId}/storylines`, data),

  /** 合并两条故事线 */
  merge: (novelId: string, data: {
    sourceId: string
    targetId: string
    reason?: string
  }) => request.post(`${BASE}/${novelId}/storylines/merge`, data),

  /** 更新故事线 */
  update: (novelId: string, storylineId: string, data: any) =>
    request.put(`${BASE}/${novelId}/storylines/${storylineId}`, data),
}

// ============ 审查动作 ============
export const plotReviewActionsApi = {
  /** 获取待处理审查动作 */
  list: (novelId: string) =>
    request.get(`${BASE}/${novelId}/review-actions`),

  /** 执行审查动作 */
  execute: (novelId: string, actionId: string, data?: any) =>
    request.post(`${BASE}/${novelId}/review-actions/${actionId}/execute`, data),

  /** 忽略审查动作 */
  ignore: (novelId: string, actionId: string) =>
    request.post(`${BASE}/${novelId}/review-actions/${actionId}/ignore`),
}

// 重新导出 workflow 中的旧 API（保持兼容）
export {
  plotGovernanceRulesApi,
  plotGovernanceChecksApi,
  plotChapterBudgetsApi,
} from './workflow'
