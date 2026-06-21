/**
 * PlotPilot 引擎 API — 伏笔注册表、自动状态机、张力心电图、十步管线、专用引擎、风格分析、章节评审
 */
import request from './request'

const BASE = '/api/v1/plot'

// ============ Foreshadow Registry (伏笔注册表) ============
export const plotForeshadowRegistryApi = {
  getActive: (novelId: string) => request.get(`${BASE}/planning/foreshadows/active/${novelId}`),
  detectReveals: (novelId: string, chapterId: string) =>
    request.post(`${BASE}/planning/foreshadows/detect-reveals/${novelId}/${chapterId}`),
  autoClose: (id: string, revealChapterId: string, revealChapterTitle: string) =>
    request.post(`${BASE}/planning/foreshadows/${id}/auto-close`, { revealChapterId, revealChapterTitle }),
  detectNew: (novelId: string, chapterId: string) =>
    request.post(`${BASE}/planning/foreshadows/detect-new/${novelId}/${chapterId}`),
  healthCheck: (novelId: string) => request.get(`${BASE}/planning/foreshadows/health/${novelId}`),
  getStats: (novelId: string) => request.get(`${BASE}/planning/foreshadows/stats/${novelId}`),
}

// ============ Autopilot State Machine (自动状态机) ============
export const plotAutopilotEngineApi = {
  start: (novelId: string, config: any) => request.post(`${BASE}/autopilot/start/${novelId}`, config),
  pause: (taskId: string) => request.post(`${BASE}/autopilot/tasks/${taskId}/pause`),
  resume: (taskId: string) => request.post(`${BASE}/autopilot/tasks/${taskId}/resume`),
  stop: (taskId: string) => request.post(`${BASE}/autopilot/tasks/${taskId}/stop`),
  getStatus: (taskId: string) => request.get(`${BASE}/autopilot/tasks/${taskId}/status`),
}

// ============ Post-Chapter Pipeline (章后管线) ============
export const plotPipelineApi = {
  execute: (novelId: string, chapterId: string) =>
    request.post(`${BASE}/autopilot/pipeline/execute/${novelId}/${chapterId}`),
}

// ============ Tension Cardiogram (张力心电图) ============
export const plotTensionApi = {
  getCurve: (novelId: string) => request.get(`${BASE}/autopilot/tension/curve/${novelId}`),
  getStats: (novelId: string) => request.get(`${BASE}/autopilot/tension/stats/${novelId}`),
  getAnomalies: (novelId: string) => request.get(`${BASE}/autopilot/tension/anomalies/${novelId}`),
}

// ============ 10-Step Story Pipeline (十步管线) ============
export const plotStoryPipelineApi = {
  execute: (novelId: string, chapterNumber: number) =>
    request.post(`${BASE}/generation/pipeline/execute/${novelId}/${chapterNumber}`),
}

// ============ Evolution Engine (演化引擎) ============
export const plotEvolutionApi = {
  evolveCharacterStates: (novelId: string, chapterId: string) =>
    request.post(`${BASE}/generation/evolution/character-states/${novelId}/${chapterId}`),
  evolveRelationships: (novelId: string, chapterId: string) =>
    request.post(`${BASE}/generation/evolution/relationships/${novelId}/${chapterId}`),
}

// ============ Governance Engine (契约引擎) ============
export const plotGovernanceApi = {
  checkContract: (novelId: string, chapterId: string) =>
    request.post(`${BASE}/generation/governance/check/${novelId}/${chapterId}`),
}

// ============ Memory Engine (记忆引擎) ============
export const plotMemoryApi = {
  getCharacterContext: (novelId: string, characterId: string) =>
    request.get(`${BASE}/generation/memory/character/${novelId}/${characterId}`),
  getNovelContext: (novelId: string) =>
    request.get(`${BASE}/generation/memory/novel/${novelId}`),
  getCharacterMemories: (novelId: string, characterId: string) =>
    request.get(`${BASE}/generation/memory/character/${novelId}/${characterId}/memories`),
}

// ============ Style Analyzer (风格分析) ============
export const plotStyleApi = {
  buildBaseline: (novelId: string) =>
    request.get(`${BASE}/novels/${novelId}/chapters/style/baseline`),
  analyzeChapter: (novelId: string, chapterId: string) =>
    request.get(`${BASE}/novels/${novelId}/chapters/${chapterId}/style`),
  detectDrift: (novelId: string, chapterId: string) =>
    request.get(`${BASE}/novels/${novelId}/chapters/${chapterId}/style/drift`),
  getReport: (novelId: string) =>
    request.get(`${BASE}/novels/${novelId}/chapters/style/report`),
}

// ============ Chapter Review (章节评审) ============
export const plotReviewApi = {
  review: (novelId: string, chapterId: string) =>
    request.get(`${BASE}/novels/${novelId}/chapters/${chapterId}/review`),
  checkConsistency: (novelId: string, chapterId: string) =>
    request.get(`${BASE}/novels/${novelId}/chapters/${chapterId}/consistency`),
  suggestRevisions: (novelId: string, chapterId: string) =>
    request.get(`${BASE}/novels/${novelId}/chapters/${chapterId}/revisions`),
}
