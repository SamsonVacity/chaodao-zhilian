/**
 * PlotPilot — 宏观重构 API
 * 端点: /novels/:novelId/macro-refactor/*
 */
import { get, post } from '../plot-client'

export interface LogicBreakpoint {
  event_id: string
  chapter: number
  reason: string
  tags: string[]
  breakpoint_type: 'OOC' | 'CHARACTER_BREAKOUT' | 'SCAR_TRIGGERED'
  related_scar_id?: string
  breakout_reason?: string
  character_id?: string
}

export interface RefactorMutation {
  type: string
  tag?: string
  new_summary?: string
  old?: string
  new?: string
}

export interface RefactorProposalPayload {
  event_id: string
  author_intent: string
  current_event_summary: string
  current_tags: string[]
  user_prompt?: string
}

export interface RefactorProposal {
  natural_language_suggestion: string
  suggested_mutations: RefactorMutation[]
  suggested_tags: string[]
  reasoning: string
}

export interface ApplyMutationPayload {
  event_id: string
  mutations: RefactorMutation[]
  reason?: string
}

export interface ApplyMutationResponse {
  success: boolean
  updated_event: {
    event_id: string
    chapter_number: number
    event_summary: string
    tags: string[]
  }
  applied_mutations: Array<{ type: string; applied: boolean; message?: string }>
}

export interface MacroDiagnosisResult {
  id: string
  novel_id: string
  trigger_reason: string
  trait: string
  conflict_tags: string[]
  breakpoints: LogicBreakpoint[]
  breakpoint_count: number
  status: string
  resolved: number
  resolved_at?: string
  resolved_by?: string
  error_message?: string
  context_patch?: string
  total_words_at_run: number
  created_at: string
}

export interface DiagnosisRunResult {
  total_breakpoints: number
  traits_scanned: number
  results: Array<{
    id: string
    trait: string
    breakpoint_count: number
    status: string
    context_patch?: string
    created_at: string
  }>
}

export const macroRefactorApi = {
  /** 扫描人设冲突断点 */
  scanBreakpoints: (novelId: string, trait: string, conflictTags?: string) =>
    get<LogicBreakpoint[]>(`/novels/${novelId}/macro-refactor/breakpoints`, {
      trait,
      conflict_tags: conflictTags,
    }),

  /** 生成 AI 重构提案 */
  generateProposal: (novelId: string, payload: RefactorProposalPayload) =>
    post<RefactorProposal>(`/novels/${novelId}/macro-refactor/proposals`, payload),

  /** 应用重构 mutations */
  applyMutations: (novelId: string, payload: ApplyMutationPayload) =>
    post<ApplyMutationResponse>(`/novels/${novelId}/macro-refactor/apply`, payload),

  /** 最新诊断结果 */
  getLatestDiagnosis: (novelId: string) =>
    get<MacroDiagnosisResult | null>(`/novels/${novelId}/macro-refactor/diagnosis/latest`),

  /** 诊断历史 */
  getDiagnosisHistory: (novelId: string, limit = 10) =>
    get<MacroDiagnosisResult[]>(`/novels/${novelId}/macro-refactor/diagnosis/history`, { limit }),

  /** 手动触发诊断 */
  runDiagnosis: (novelId: string, traits?: string[]) =>
    post<DiagnosisRunResult>(
      `/novels/${novelId}/macro-refactor/diagnosis/run`,
      {},
      { traits: traits?.join(',') },
    ),

  /** 标记已解决 */
  resolveDiagnosis: (novelId: string, diagnosisId: string) =>
    post<{ success: boolean; message: string }>(
      `/novels/${novelId}/macro-refactor/diagnosis/${diagnosisId}/resolve`,
    ),
}
