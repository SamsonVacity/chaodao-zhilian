/**
 * 墨枢 PlotPilot — 工作台聚合 API
 * 小说创作全量上下文（故事线/弧光/编年史/知识/关系/伏笔/宏观状态）
 */
import request from '../request'

const BASE = '/api/v1/plot/workbench'

export const plotWorkbenchApi = {
  /** 获取小说工作台全量上下文 */
  getContext: (novelId: string, params?: { layers?: string; includeKnowledge?: boolean }) =>
    request.get(`${BASE}/${novelId}/workbench-context`, params),

  /** 获取故事线摘要 */
  getStorylines: (novelId: string) =>
    request.get(`${BASE}/${novelId}/storylines`),

  /** 获取角色弧光 */
  getArcs: (novelId: string) =>
    request.get(`${BASE}/${novelId}/arcs`),

  /** 获取编年史 */
  getChronicles: (novelId: string) =>
    request.get(`${BASE}/${novelId}/chronicles`),

  /** 获取知识图谱 */
  getKnowledge: (novelId: string) =>
    request.get(`${BASE}/${novelId}/knowledge`),

  /** 获取关系网络 */
  getRelationships: (novelId: string) =>
    request.get(`${BASE}/${novelId}/relationships`),

  /** 获取伏笔摘要 */
  getForeshadows: (novelId: string) =>
    request.get(`${BASE}/${novelId}/foreshadows`),

  /** 获取宏观状态 */
  getMacroState: (novelId: string) =>
    request.get(`${BASE}/${novelId}/macro-state`),
}
