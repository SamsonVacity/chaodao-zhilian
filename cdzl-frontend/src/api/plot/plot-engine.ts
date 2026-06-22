/**
 * 墨枢 PlotPilot — 情节引擎 API
 */
import request from '../request'

const BASE = '/api/v1/engine/plot'

export const plotPlotEngineApi = {
  /** 情节连贯性检查 */
  checkCoherence: (data: any) => request.post(`${BASE}/check-coherence`, data),
  /** 伏笔闭合检查 */
  checkForeshadowClosure: (data: any) => request.post(`${BASE}/check-foreshadow-closure`, data),
  /** 情节节点建议 */
  suggestPlotPoints: (data: any) => request.post(`${BASE}/suggest-plot-points`, data),
}
