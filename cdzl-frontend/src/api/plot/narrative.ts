/**
 * 墨枢 PlotPilot — 叙事分析 API
 * 叙事事实、债务、状态锁定
 */
import request from '../request'

const BASE = '/api/v1/plot/narrative'

// ============ Narrative Analyses ============
export const plotNarrativeAnalysesApi = {
  list: (novelId: string) => request.get(`${BASE}/analyses?novelId=${novelId}`),
  get: (id: string) => request.get(`${BASE}/analyses/${id}`),
  create: (data: any) => request.post(`${BASE}/analyses`, data),
  delete: (id: string) => request.delete(`${BASE}/analyses/${id}`),
}

// ============ Narrative Beats ============
export const plotNarrativeBeatsApi = {
  list: (novelId: string, chapterId?: string) => {
    let url = `${BASE}/beats?novelId=${novelId}`
    if (chapterId) url += `&chapterId=${chapterId}`
    return request.get(url)
  },
  get: (id: string) => request.get(`${BASE}/beats/${id}`),
  create: (data: any) => request.post(`${BASE}/beats`, data),
  update: (id: string, data: any) => request.patch(`${BASE}/beats/${id}`, data),
  delete: (id: string) => request.delete(`${BASE}/beats/${id}`),
  reorder: (novelId: string, beatIds: string[]) =>
    request.post(`${BASE}/beats/reorder`, { novelId, beatIds }),
  autoGenerate: (novelId: string, chapterId?: string) =>
    request.post(`${BASE}/beats/auto-generate`, { novelId, chapterId }),
}

// ============ Tension ============
export const plotNarrativeTensionApi = {
  getCurve: (novelId: string) => request.get(`${BASE}/tension/curve/${novelId}`),
  getStats: (novelId: string) => request.get(`${BASE}/tension/stats/${novelId}`),
}

// ============ Emotion ============
export const plotNarrativeEmotionApi = {
  getChapterEmotion: (novelId: string, chapterId: string) =>
    request.get(`${BASE}/emotion/${novelId}/${chapterId}`),
  getNovelEmotion: (novelId: string) =>
    request.get(`${BASE}/emotion/${novelId}`),
}

// ============ 叙事事实 ============
export const plotFactsApi = {
  /** 提取章节叙事事实 */
  extract: (novelId: string, data: {
    chapterId?: string
    chapterNumber?: number
    content?: string
  }) => request.post(`${BASE}/facts/extract`, { novelId, ...data }),

  /** 查询叙事事实 */
  list: (novelId: string, params?: {
    chapter?: number
    entityType?: string
    subject?: string
    minConfidence?: number
    limit?: number
  }) => request.get(`${BASE}/facts`, { params: { novelId, ...params } }),

  /** 获取事实详情 */
  get: (factId: string) =>
    request.get(`${BASE}/facts/${factId}`),
}

// ============ 叙事债务 ============
export const plotDebtsApi = {
  /** 列出叙事债务 */
  list: (novelId: string, params?: {
    status?: 'open' | 'closed'
    priority?: 'high' | 'medium' | 'low'
  }) => request.get(`${BASE}/debts`, { params: { novelId, ...params } }),

  /** 关闭债务 */
  close: (novelId: string, debtId: string, data?: { resolution?: string }) =>
    request.post(`${BASE}/debts/${debtId}/close`, { novelId, ...data }),

  /** 获取债务详情 */
  get: (debtId: string) =>
    request.get(`${BASE}/debts/${debtId}`),
}

// ============ 状态锁定 ============
export const plotStateLockApi = {
  /** 获取章节状态锁定 */
  get: (novelId: string, chapter: number) =>
    request.get(`${BASE}/state-lock`, { params: { novelId, chapter } }),

  /** 列出所有状态锁定 */
  list: (novelId: string) =>
    request.get(`${BASE}/state-locks`, { params: { novelId } }),
}
