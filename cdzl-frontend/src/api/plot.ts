/**
 * 墨枢 PlotPilot API 封装
 * 
 * 复用超导智联现有的 axios 实例，自动带 Bearer Token
 */
import request from './request'

// ============ Novels ============
export const plotNovelsApi = {
  list: () => request.get('/api/v1/plot/novels'),
  get: (id: string) => request.get(`/api/v1/plot/novels/${id}`),
  create: (data: any) => request.post('/api/v1/plot/novels', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/novels/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/novels/${id}`),
}

// ============ Chapters ============
export const plotChaptersApi = {
  list: (novelId: string) => request.get(`/api/v1/plot/novels/${novelId}/chapters`),
  get: (novelId: string, id: string) => request.get(`/api/v1/plot/novels/${novelId}/chapters/${id}`),
  create: (novelId: string, data: any) => request.post(`/api/v1/plot/novels/${novelId}/chapters`, data),
  update: (novelId: string, id: string, data: any) => request.patch(`/api/v1/plot/novels/${novelId}/chapters/${id}`, data),
  delete: (novelId: string, id: string) => request.delete(`/api/v1/plot/novels/${novelId}/chapters/${id}`),
}

// ============ Bible — 世界观设定 ============
export const plotBibleCharactersApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/bibles/characters/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/bibles/characters/${id}`),
  create: (data: any) => request.post('/api/v1/plot/bibles/characters', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/bibles/characters/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/bibles/characters/${id}`),
}

export const plotBibleRelationsApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/bibles/relations/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/bibles/relations/${id}`),
  create: (data: any) => request.post('/api/v1/plot/bibles/relations', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/bibles/relations/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/bibles/relations/${id}`),
}

export const plotBibleWorldSettingsApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/bibles/world-settings/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/bibles/world-settings/${id}`),
  create: (data: any) => request.post('/api/v1/plot/bibles/world-settings', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/bibles/world-settings/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/bibles/world-settings/${id}`),
}

export const plotBibleLocationsApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/bibles/locations/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/bibles/locations/${id}`),
  create: (data: any) => request.post('/api/v1/plot/bibles/locations', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/bibles/locations/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/bibles/locations/${id}`),
}

export const plotBibleTimelinesApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/bibles/timelines/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/bibles/timelines/${id}`),
  create: (data: any) => request.post('/api/v1/plot/bibles/timelines', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/bibles/timelines/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/bibles/timelines/${id}`),
}

// ============ Planning — 故事规划 ============
export const plotPlanningStoryNodesApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/planning/story-nodes/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/planning/story-nodes/${id}`),
  create: (data: any) => request.post('/api/v1/plot/planning/story-nodes', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/planning/story-nodes/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/planning/story-nodes/${id}`),
}

export const plotPlanningStorylinesApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/planning/storylines/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/planning/storylines/${id}`),
  create: (data: any) => request.post('/api/v1/plot/planning/storylines', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/planning/storylines/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/planning/storylines/${id}`),
}

export const plotPlanningPlotArcsApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/planning/plot-arcs/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/planning/plot-arcs/${id}`),
  create: (data: any) => request.post('/api/v1/plot/planning/plot-arcs', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/planning/plot-arcs/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/planning/plot-arcs/${id}`),
}

export const plotPlanningPlotPointsApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/planning/plot-points/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/planning/plot-points/${id}`),
  create: (data: any) => request.post('/api/v1/plot/planning/plot-points', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/planning/plot-points/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/planning/plot-points/${id}`),
}

export const plotPlanningForeshadowsApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/planning/foreshadows/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/planning/foreshadows/${id}`),
  create: (data: any) => request.post('/api/v1/plot/planning/foreshadows', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/planning/foreshadows/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/planning/foreshadows/${id}`),
}

// ============ Generation — AI 生成管理 ============
export const plotGenerationRunsApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/generation/runs/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/generation/runs/${id}`),
  create: (data: any) => request.post('/api/v1/plot/generation/runs', data),
  generate: (data: any) => request.post('/api/v1/plot/generation/generate', data),
}

export const plotGenerationPresetsApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/generation/presets/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/generation/presets/${id}`),
  create: (data: any) => request.post('/api/v1/plot/generation/presets', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/generation/presets/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/generation/presets/${id}`),
}

export const plotGenerationTemplatesApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/generation/templates/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/generation/templates/${id}`),
  create: (data: any) => request.post('/api/v1/plot/generation/templates', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/generation/templates/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/generation/templates/${id}`),
}

// ============ Autopilot — 自动推进 ============
export const plotAutopilotTasksApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/autopilot/tasks/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/autopilot/tasks/${id}`),
  create: (data: any) => request.post('/api/v1/plot/autopilot/tasks', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/autopilot/tasks/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/autopilot/tasks/${id}`),
  execute: (id: string) => request.post(`/api/v1/plot/autopilot/tasks/${id}/execute`),
}

export const plotAutopilotLogsApi = {
  listByTask: (taskId: string) => request.get(`/api/v1/plot/autopilot/logs/task/${taskId}`),
  get: (id: string) => request.get(`/api/v1/plot/autopilot/logs/${id}`),
}

export const plotAutopilotSchedulesApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/autopilot/schedules/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/autopilot/schedules/${id}`),
  create: (data: any) => request.post('/api/v1/plot/autopilot/schedules', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/autopilot/schedules/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/autopilot/schedules/${id}`),
}

// ============ Knowledge — 知识管理 ============
export const plotKnowledgeTriplesApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/knowledge/triples/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/knowledge/triples/${id}`),
  create: (data: any) => request.post('/api/v1/plot/knowledge/triples', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/knowledge/triples/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/knowledge/triples/${id}`),
}

export const plotKnowledgeChapterSummariesApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/knowledge/chapter-summaries/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/knowledge/chapter-summaries/${id}`),
  create: (data: any) => request.post('/api/v1/plot/knowledge/chapter-summaries', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/knowledge/chapter-summaries/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/knowledge/chapter-summaries/${id}`),
}

export const plotKnowledgeNotesApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/knowledge/notes/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/knowledge/notes/${id}`),
  create: (data: any) => request.post('/api/v1/plot/knowledge/notes', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/knowledge/notes/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/knowledge/notes/${id}`),
}

// ============ Vector — 向量检索 ============
export const plotVectorIndicesApi = {
  listByNovel: (novelId: string) => request.get(`/api/v1/plot/vector/indices/novel/${novelId}`),
  get: (id: string) => request.get(`/api/v1/plot/vector/indices/${id}`),
  create: (data: any) => request.post('/api/v1/plot/vector/indices', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/vector/indices/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/vector/indices/${id}`),
}

export const plotVectorDocumentsApi = {
  listByIndex: (indexId: string) => request.get(`/api/v1/plot/vector/documents/index/${indexId}`),
  get: (id: string) => request.get(`/api/v1/plot/vector/documents/${id}`),
  create: (data: any) => request.post('/api/v1/plot/vector/documents', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/vector/documents/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/vector/documents/${id}`),
  embed: (id: string) => request.post(`/api/v1/plot/vector/documents/${id}/embed`),
}

export const plotVectorSearchApi = {
  search: (data: any) => request.post('/api/v1/plot/vector/search', data),
  logsByIndex: (indexId: string) => request.get(`/api/v1/plot/vector/logs/index/${indexId}`),
}

// ============ LLM Profiles — LLM 模型配置 ============
export const plotLlmProfilesApi = {
  list: () => request.get('/api/v1/plot/llm-profiles'),
  get: (id: string) => request.get(`/api/v1/plot/llm-profiles/${id}`),
  create: (data: any) => request.post('/api/v1/plot/llm-profiles', data),
  update: (id: string, data: any) => request.patch(`/api/v1/plot/llm-profiles/${id}`, data),
  delete: (id: string) => request.delete(`/api/v1/plot/llm-profiles/${id}`),
}

// ============ LLM Config — LLM 全局配置 ============
export const plotLlmConfigApi = {
  getAllMeta: () => request.get('/api/v1/plot/llm-config/meta'),
  getMeta: (key: string) => request.get(`/api/v1/plot/llm-config/meta/${key}`),
  setMeta: (key: string, value: string) => request.post(`/api/v1/plot/llm-config/meta/${key}`, { value }),
  deleteMeta: (key: string) => request.delete(`/api/v1/plot/llm-config/meta/${key}`),
  getEmbeddingConfig: () => request.get('/api/v1/plot/llm-config/embedding'),
  updateEmbeddingConfig: (data: any) => request.put('/api/v1/plot/llm-config/embedding', data),
}

// ============ LLM Prompts — 提示词模板 ============
export const plotLlmPromptsApi = {
  listTemplates: () => request.get('/api/v1/plot/prompts/templates'),
  getTemplate: (id: string) => request.get(`/api/v1/plot/prompts/templates/${id}`),
  createTemplate: (data: any) => request.post('/api/v1/plot/prompts/templates', data),
  updateTemplate: (id: string, data: any) => request.patch(`/api/v1/plot/prompts/templates/${id}`, data),
  deleteTemplate: (id: string) => request.delete(`/api/v1/plot/prompts/templates/${id}`),
  listNodes: () => request.get('/api/v1/plot/prompts/nodes'),
  listNodesByTemplate: (templateId: string) => request.get(`/api/v1/plot/prompts/nodes/by-template/${templateId}`),
  getNode: (id: string) => request.get(`/api/v1/plot/prompts/nodes/${id}`),
  createNode: (data: any) => request.post('/api/v1/plot/prompts/nodes', data),
  updateNode: (id: string, data: any) => request.patch(`/api/v1/plot/prompts/nodes/${id}`, data),
  deleteNode: (id: string) => request.delete(`/api/v1/plot/prompts/nodes/${id}`),
  listVersions: (nodeId: string) => request.get(`/api/v1/plot/prompts/nodes/${nodeId}/versions`),
  createVersion: (nodeId: string, data: any) => request.post(`/api/v1/plot/prompts/nodes/${nodeId}/versions`, data),
  deleteVersion: (id: string) => request.delete(`/api/v1/plot/prompts/versions/${id}`),
}

// ============ LLM Variables — 变量注册表 ============
export const plotLlmVariablesApi = {
  list: () => request.get('/api/v1/plot/variables'),
  get: (name: string) => request.get(`/api/v1/plot/variables/${name}`),
  createOrUpdate: (name: string, data: any) => request.post(`/api/v1/plot/variables/${name}`, data),
  delete: (name: string) => request.delete(`/api/v1/plot/variables/${name}`),
}

// ============ LLM Engine — LLM 调用与测试 ============
export const plotLlmEngineApi = {
  generate: (data: any) => request.post('/api/v1/engine/llm/generate', data),
  health: () => request.get('/api/v1/engine/llm/health'),
  test: (data: any) => request.post('/api/v1/engine/llm/generate', data), // 测试即调用 generate
}
