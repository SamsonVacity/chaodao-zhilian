/**
 * 墨枢 PlotPilot — 叙事分析 API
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
