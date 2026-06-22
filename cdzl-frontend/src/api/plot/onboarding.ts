/**
 * 墨枢 PlotPilot — 新书向导 API
 */
import request from '../request'

const BASE = '/api/v1/plot/onboarding'

export const plotOnboardingApi = {
  getStages: (novelId: string) => request.get(`${BASE}/stages?novelId=${novelId}`),
  getStage: (novelId: string, stageKey: string) =>
    request.get(`${BASE}/stages/${novelId}/${stageKey}`),
  updateStageData: (stageId: string, data: any) =>
    request.patch(`${BASE}/stages/${stageId}`, data),
  generateStage: (stageId: string, context?: any) =>
    request.post(`${BASE}/stages/${stageId}/generate`, { context }),
  completeStage: (stageId: string, outputData?: any) =>
    request.post(`${BASE}/stages/${stageId}/complete`, { outputData }),
  skipStage: (stageId: string) =>
    request.post(`${BASE}/stages/${stageId}/skip`),
  getProgress: (novelId: string) =>
    request.get(`${BASE}/progress/${novelId}`),
  initStages: (novelId: string) =>
    request.post(`${BASE}/init/${novelId}`),
}
