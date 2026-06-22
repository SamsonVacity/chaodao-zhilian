/**
 * 墨枢 PlotPilot — 质量护栏 API
 * 全维度质量检查、单护栏检查
 */
import request from '../request'

const BASE = '/api/v1/plot/guardrails'

// ============ 质量检查 ============
export const plotGuardrailsApi = {
  /** 对章节执行全维度质量检查 */
  check: (novelId: string, data: {
    chapterId?: string
    chapterNumber?: number
    content?: string
  }) => request.post(`${BASE}/${novelId}/check`, data),

  /** 获取检查历史 */
  history: (novelId: string, params?: {
    chapter?: number
    limit?: number
  }) => request.get(`${BASE}/${novelId}/checks`, { params }),

  /** 获取最新检查结果 */
  latest: (novelId: string, chapter?: number) =>
    request.get(`${BASE}/${novelId}/checks/latest`, { params: { chapter } }),
}

// ============ 单护栏检查 ============
export const plotSingleGuardrailApi = {
  /** 对单个维度执行检查 */
  check: (novelId: string, data: {
    chapterId?: string
    chapterNumber?: number
    guardrail: 'language_style' | 'character_consistency' | 'plot_density' |
      'rhythm' | 'viewpoint' | 'macro_pacing' | 'naming'
    content?: string
  }) => request.post(`${BASE}/${novelId}/single-check`, data),
}

// ============ 护栏配置 ============
export const plotGuardrailConfigApi = {
  /** 获取护栏权重配置 */
  get: (novelId: string) =>
    request.get(`${BASE}/${novelId}/config`),

  /** 更新护栏权重配置 */
  update: (novelId: string, data: {
    weights?: Record<string, number>
    thresholds?: Record<string, { warning: number; error: number }>
  }) => request.put(`${BASE}/${novelId}/config`, data),
}

/** 护栏权重默认值 */
export const GUARDRAIL_WEIGHTS = {
  language_style: 23,
  character_consistency: 23,
  plot_density: 18,
  rhythm: 13,
  viewpoint: 10,
  macro_pacing: 8,
  naming: 5,
} as const

/** 护栏中文名称映射 */
export const GUARDRAIL_LABELS: Record<string, string> = {
  language_style: '语言风格',
  character_consistency: '角色一致性',
  plot_density: '情节密度',
  rhythm: '节奏感',
  viewpoint: '视角控制',
  macro_pacing: '宏观节奏',
  naming: '命名规范',
}
