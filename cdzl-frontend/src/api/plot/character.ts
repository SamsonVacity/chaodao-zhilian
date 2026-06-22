/**
 * 墨枢 PlotPilot — 角色引擎 API
 */
import request from '../request'

const BASE = '/api/v1/engine/character'

export const plotCharacterEngineApi = {
  /** 角色弧光评审 */
  reviewArc: (data: any) => request.post(`${BASE}/review-arc`, data),
  /** 角色一致性检查 */
  checkConsistency: (data: any) => request.post(`${BASE}/check-consistency`, data),
  /** 角色状态更新 */
  updateState: (data: any) => request.post(`${BASE}/update-state`, data),
}
