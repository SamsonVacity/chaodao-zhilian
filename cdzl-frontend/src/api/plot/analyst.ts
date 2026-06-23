/**
 * 墨枢 PlotPilot — 叙事分析 API
 * 伏笔账本 / 角色状态 / 风格指纹 / 风格漂移
 */
import request from '../request'

// 后端 analyst controller: @Controller('novels')，全局前缀 api/v1/plot
// 实际路径: /api/v1/plot/novels/:novelId/...
const BASE = '/plot/novels'

// ============ 伏笔账本 (Foreshadow Ledger) ============
export const plotForeshadowLedgerApi = {
  list: (novelId: string, params?: any) =>
    request.get(`${BASE}/${novelId}/foreshadow-ledger`, params),
  create: (novelId: string, data: any) =>
    request.post(`${BASE}/${novelId}/foreshadow-ledger`, data),
  update: (novelId: string, entryId: string, data: any) =>
    request.patch(`${BASE}/${novelId}/foreshadow-ledger/${entryId}`, data),
  delete: (novelId: string, entryId: string) =>
    request.delete(`${BASE}/${novelId}/foreshadow-ledger/${entryId}`),
  getOpen: (novelId: string) =>
    request.get(`${BASE}/${novelId}/foreshadow-ledger/open`),
  close: (novelId: string, entryId: string, data: any) =>
    request.post(`${BASE}/${novelId}/foreshadow-ledger/${entryId}/close`, data),
}

// ============ 角色叙事状态 (Narrative State) ============
export const plotNarrativeStateApi = {
  getState: (novelId: string, entityId: string) =>
    request.get(`${BASE}/${novelId}/entities/${entityId}/state`),
}

// ============ 风格指纹 (Voice Fingerprint) ============
export const plotVoiceFingerprintApi = {
  get: (novelId: string) =>
    request.get(`${BASE}/${novelId}/voice/fingerprint`),
  refresh: (novelId: string) =>
    request.post(`${BASE}/${novelId}/voice/fingerprint/refresh`),
}

// ============ 风格样本 (Voice Samples) ============
export const plotVoiceSamplesApi = {
  list: (novelId: string) =>
    request.get(`${BASE}/${novelId}/voice/samples`),
  create: (novelId: string, data: any) =>
    request.post(`${BASE}/${novelId}/voice/samples`, data),
  delete: (novelId: string, sampleId: string) =>
    request.delete(`${BASE}/${novelId}/voice/samples/${sampleId}`),
}

// ============ 风格漂移 (Style Drift) ============
export const plotStyleDriftApi = {
  score: (novelId: string, chapterId: string, data?: any) =>
    request.post(`${BASE}/${novelId}/voice/drift/score`, { chapterId, ...data }),
  list: (novelId: string) =>
    request.get(`${BASE}/${novelId}/voice/drift`),
}
