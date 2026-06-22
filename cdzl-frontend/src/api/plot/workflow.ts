/**
 * 墨枢 PlotPilot — 工作流 & 叙事治理 API
 */
import request from '../request'

const BASE = '/api/v1/plot'

// ============ Workflows ============
export const plotWorkflowsApi = {
  list: (novelId: string) => request.get(`${BASE}/workflows?novelId=${novelId}`),
  get: (id: string) => request.get(`${BASE}/workflows/${id}`),
  create: (novelId: string, data: any) => request.post(`${BASE}/workflows`, { ...data, novelId }),
  update: (id: string, data: any) => request.patch(`${BASE}/workflows/${id}`, data),
  delete: (id: string) => request.delete(`${BASE}/workflows/${id}`),
  execute: (workflowId: string, data: any) => request.post(`${BASE}/workflows/${workflowId}/run`, data),
  getRuns: (workflowId: string) => request.get(`${BASE}/workflows/${workflowId}/runs`),
  getRunDetail: (runId: string) => request.get(`${BASE}/workflow-runs/${runId}`),
  getPresets: (type: string) => request.get(`${BASE}/workflows/presets/${type}`),
}

// ============ Governance Rules ============
export const plotGovernanceRulesApi = {
  list: (novelId: string) => request.get(`${BASE}/governance/rules?novelId=${novelId}`),
  get: (id: string) => request.get(`${BASE}/governance/rules/${id}`),
  create: (novelId: string, data: any) => request.post(`${BASE}/governance/rules`, { ...data, novelId }),
  update: (id: string, data: any) => request.patch(`${BASE}/governance/rules/${id}`, data),
  delete: (id: string) => request.delete(`${BASE}/governance/rules/${id}`),
}

// ============ Governance Checks ============
export const plotGovernanceChecksApi = {
  runCheck: (novelId: string, data: any) =>
    request.post(`${BASE}/governance/checks/${novelId}`, data),
  list: (novelId: string, chapterId?: string) => {
    let url = `${BASE}/governance/checks?novelId=${novelId}`
    if (chapterId) url += `&chapterId=${chapterId}`
    return request.get(url)
  },
}

// ============ Chapter Budgets ============
export const plotChapterBudgetsApi = {
  get: (novelId: string, chapterId?: string) => {
    let url = `${BASE}/governance/budgets?novelId=${novelId}`
    if (chapterId) url += `&chapterId=${chapterId}`
    return request.get(url)
  },
  create: (novelId: string, data: any) =>
    request.post(`${BASE}/governance/budgets`, { ...data, novelId }),
  update: (id: string, data: any) =>
    request.patch(`${BASE}/governance/budgets/${id}`, data),
}
